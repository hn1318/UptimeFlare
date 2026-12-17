import Head from 'next/head'
import { useTranslation } from 'react-i18next'
import { Button, Center, Stack, Text, Title } from '@mantine/core'
import { IconAlertTriangle } from '@tabler/icons-react'

/**
 * Custom 500 page. Next.js uses this instead of its built-in, unstyled
 * "500 Internal Server Error" text whenever a server-side error slips through,
 * and whenever a CDN/runtime error maps to a 5xx response.
 */
export default function ServerErrorPage() {
  const { t } = useTranslation('common')

  return (
    <>
      <Head>
        <title>500 · {t('Something went wrong')}</title>
        <meta name="robots" content="noindex" />
      </Head>
      <Center style={{ minHeight: '80vh', padding: '0 16px' }}>
        <Stack align="center" gap="xs" style={{ maxWidth: 440, textAlign: 'center' }}>
          <IconAlertTriangle style={{ width: 56, height: 56, color: '#d97706' }} />
          <Title order={2}>{t('Something went wrong')}</Title>
          <Text c="dimmed">{t('An unexpected error occurred. Please reload the page.')}</Text>
          <Button variant="light" mt="sm" onClick={() => window.location.reload()}>
            {t('Try again')}
          </Button>
        </Stack>
      </Center>
    </>
  )
}
