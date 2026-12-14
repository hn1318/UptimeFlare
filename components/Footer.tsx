import { Divider } from '@mantine/core'
import type { PageSettings } from '@/types/db'

export default function Footer({ page }: { page: PageSettings }) {
  const defaultFooter =
    '<p style="text-align: center; font-size: 12px; margin-top: 10px;"> Powered by <a href="https://github.com/lyc8503/UptimeFlare" target="_blank" rel="noreferrer">UptimeFlare</a>. </p>'

  return (
    <>
      <Divider mt="lg" />
      <div dangerouslySetInnerHTML={{ __html: page.customFooter || defaultFooter }} />
    </>
  )
}
