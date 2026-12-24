export default defineNuxtPlugin(async () => {
  const { fetchMe } = useAuth()
  const { fetchSaves } = useSaves()
  await fetchMe()
  await fetchSaves()
})
