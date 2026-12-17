import { Line } from 'react-chartjs-2'
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip as ChartTooltip,
  Legend,
  TimeScale,
} from 'chart.js'
import 'chartjs-adapter-moment'
import { MonitorState, PublicMonitorTarget } from '@/types/config'
import { codeToCountry } from '@/util/iata'
import { useTranslation } from 'react-i18next'
import { memo, useEffect, useMemo, useRef, useState } from 'react'

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  ChartTooltip,
  Legend,
  TimeScale
)

/**
 * Charts are by far the most expensive thing to mount, and collapsed groups keep
 * their panels in the DOM (hidden). Only create the Chart.js instance once the
 * holder is actually visible, so expanding a group neither blocks the transition
 * nor builds charts nobody can see.
 */
function useMountWhenVisible() {
  const ref = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    if (visible) return
    const el = ref.current
    if (!el || typeof IntersectionObserver === 'undefined') {
      setVisible(true)
      return
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true)
          observer.disconnect()
        }
      },
      { rootMargin: '300px 0px' }
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [visible])

  return { ref, visible }
}

function DetailChart({ monitor, state }: { monitor: PublicMonitorTarget; state: MonitorState }) {
  const { t } = useTranslation('common')
  const { ref, visible } = useMountWhenVisible()
  const latency = state.latency[monitor.id]

  const data = useMemo(
    () => ({
      datasets: [
        {
          data: (latency || []).map((point) => ({
            x: point.time * 1000,
            y: point.ping,
            loc: point.loc,
          })),
          borderColor: 'rgb(112, 119, 140)',
          borderWidth: 2,
          radius: 0,
          cubicInterpolationMode: 'monotone' as const,
          tension: 0.4,
        },
      ],
    }),
    [latency]
  )

  const options = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      interaction: {
        mode: 'index' as const,
        intersect: false,
      },
      animation: {
        duration: 0,
      },
      plugins: {
        tooltip: {
          callbacks: {
            label: (item: any) => {
              if (item.parsed.y) {
                return `${item.parsed.y}ms (${codeToCountry(item.raw.loc)})`
              }
            },
          },
        },
        legend: {
          display: false,
        },
        title: {
          display: true,
          text: t('Response times'),
          align: 'start' as const,
        },
      },
      scales: {
        x: {
          type: 'time' as const,
          ticks: {
            source: 'auto' as const,
            maxRotation: 0,
            autoSkip: true,
          },
        },
      },
    }),
    [t]
  )

  return (
    <div ref={ref} style={{ height: '150px' }}>
      {visible && <Line options={options} data={data} />}
    </div>
  )
}

export default memo(DetailChart)
