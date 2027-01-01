import { randomUUID } from 'crypto';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import {
  pruneUndefined,
  type ContactMessageStatus,
  type ContactMessageSummary,
  type ContactReplyResponse,
} from '@pantry-finder/shared';
import { db } from '../config/firebase';
import { ContactMessageDocument, ContactReplyDocument } from '../models/contact-message.schema';
import { sendContactReplyEmail } from './email.service';
import { ReviewError } from './review.service';

const PAGE_SIZE = 20;

function toSummary(id: string, m: ContactMessageDocument): ContactMessageSummary {
  return {
    id,
    category: m.category,
    subject: m.subject,
    message: m.message,
    userEmail: m.userEmail,
    userName: m.userName,
    status: m.status,
    createdAt: m.createdAt.toDate().toISOString(),
    readAt: m.readAt?.toDate().toISOString(),
    readBy: m.readBy,
    replies: (m.replies ?? []).map((r) => ({
      id: r.id,
      body: r.body,
      sentBy: r.sentBy,
      createdAt: r.createdAt.toDate().toISOString(),
      emailedAt: r.emailedAt?.toDate().toISOString(),
    })),
  };
}

export class ContactMessageService {
  private readonly col = db.collection('contact_messages');

  public async create(message: ContactMessageDocument): Promise<string> {
    const ref = this.col.doc();
    await ref.create(pruneUndefined(message));
    return ref.id;
  }

  /** Newest first. `cursor` is the last id of the previous page. */
  public async list(filter: { status?: ContactMessageStatus; cursor?: string }): Promise<{
    messages: ContactMessageSummary[];
    nextCursor?: string;
  }> {
    let query: FirebaseFirestore.Query = this.col;
    if (filter.status) query = query.where('status', '==', filter.status);
    query = query.orderBy('createdAt', 'desc');
    if (filter.cursor) {
      const cursorSnap = await this.col.doc(filter.cursor).get();
      if (cursorSnap.exists) query = query.startAfter(cursorSnap);
    }
    const snapshot = await query.limit(PAGE_SIZE + 1).get();
    const docs = snapshot.docs.slice(0, PAGE_SIZE);
    return {
      messages: docs.map((d) => toSummary(d.id, d.data() as ContactMessageDocument)),
      nextCursor: snapshot.docs.length > PAGE_SIZE ? docs[docs.length - 1].id : undefined,
    };
  }

  /** @returns false if the message doesn't exist. */
  public async setStatus(id: string, status: ContactMessageStatus, adminEmail: string): Promise<boolean> {
    const ref = this.col.doc(id);
    if (!(await ref.get()).exists) return false;
    await ref.update(
      status === 'read'
        ? { status, readAt: Timestamp.now(), readBy: adminEmail }
        : { status, readAt: FieldValue.delete(), readBy: FieldValue.delete() },
    );
    return true;
  }

  public async reply(id: string, body: string, adminEmail: string): Promise<ContactReplyResponse> {
    const reply: ContactReplyDocument = { id: randomUUID(), body, sentBy: adminEmail, createdAt: Timestamp.now() };
    const ref = this.col.doc(id);
    await this.read(id);
    await ref.update({ replies: FieldValue.arrayUnion(reply) });
    return this.sendReply(id, reply.id, adminEmail);
  }

  public async resendReply(id: string, replyId: string, adminEmail: string): Promise<ContactReplyResponse> {
    return this.sendReply(id, replyId, adminEmail);
  }

  private async sendReply(id: string, replyId: string, adminEmail: string): Promise<ContactReplyResponse> {
    const ref = this.col.doc(id);
    const message = await this.read(id);
    const reply = message.replies?.find((r) => r.id === replyId);
    if (!reply) throw new ReviewError('not_found');
    if (reply.emailedAt) throw new ReviewError('already_sent');

    try {
      await sendContactReplyEmail(message.userEmail, message.userName ?? '', reply.id, {
        subject: message.subject,
        reply: reply.body,
        original: message.message,
      });
    } catch (err) {
      console.error(`Reply email for ${ref.path} failed:`, err);
      return { message: toSummary(id, message), emailSent: false };
    }

    const now = Timestamp.now();
    const updated = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) throw new ReviewError('not_found');
      const current = snap.data() as ContactMessageDocument;
      const changes: Partial<ContactMessageDocument> = {
        replies: (current.replies ?? []).map((r) => (r.id === replyId ? { ...r, emailedAt: now } : r)),
        ...(current.status === 'new' && { status: 'read', readAt: now, readBy: adminEmail }),
      };
      tx.update(ref, changes);
      return { ...current, ...changes };
    });
    return { message: toSummary(id, updated), emailSent: true };
  }

  private async read(id: string): Promise<ContactMessageDocument> {
    const snap = await this.col.doc(id).get();
    if (!snap.exists) throw new ReviewError('not_found');
    return snap.data() as ContactMessageDocument;
  }

  public async delete(id: string): Promise<void> {
    await this.col.doc(id).delete();
  }
}
