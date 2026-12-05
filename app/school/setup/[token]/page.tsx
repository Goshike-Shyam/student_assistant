import { SchoolSetupForm } from './SchoolSetupForm'

export default async function SchoolSetupPage({
  params,
}: {
  params: Promise<{ token: string }>
}) {
  const { token } = await params
  return <SchoolSetupForm token={token} />
}
