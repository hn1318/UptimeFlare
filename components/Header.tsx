import { Container, Group, Image } from '@mantine/core'
import Link from 'next/link'
import classes from '@/styles/Header.module.css'
import { useTranslation } from 'react-i18next'
import LanguageSwitcher from './LanguageSwitcher'
import type { PageLink, PageSettings } from '@/types/db'

export default function Header({
  page,
  style,
}: {
  page: PageSettings
  style?: React.CSSProperties
}) {
  const { t } = useTranslation('common')
  const linkToElement = (link: PageLink, i: number) => {
    return (
      <a
        key={i}
        href={link.link}
        target={link.link.startsWith('/') ? undefined : '_blank'}
        rel={link.link.startsWith('/') ? undefined : 'noreferrer'}
        className={classes.link}
        data-active={link.highlight}
      >
        {link.label}
      </a>
    )
  }

  const links = [
    ...(page.hideIncidentHistory ? [] : [{ label: t('Incidents'), link: '/incidents' }]),
    ...(page.links || []),
  ]

  return (
    <header className={classes.header} style={style}>
      <Container size="md" className={classes.inner}>
        <div>
          <Link href="/">
            <Image
              src={page.logo || '/logo.svg'}
              h={56}
              w={{ base: 140, sm: 190 }}
              fit="contain"
              alt={page.title || 'logo'}
            />
          </Link>
        </div>

        <Group gap={5} wrap="nowrap">
          <Group gap={5} visibleFrom="sm">
            {links?.map(linkToElement)}
          </Group>

          <Group gap={5} hiddenFrom="sm">
            {links?.filter((link) => link.highlight || link.link.startsWith('/')).map(linkToElement)}
          </Group>

          <LanguageSwitcher />
        </Group>
      </Container>
    </header>
  )
}
