import { useEffect, useState, type CSSProperties } from 'react'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { benchmark } from './data/benchmark'
import './App.css'

type MetricStat = {
  avg: number | null
  max: number | null
}

type SamplePoint = {
  time: number
  progress: number
  cpuTotal: number | null
  cpuUser: number | null
  cpuSystem: number | null
  memoryUsedGiB: number | null
  memoryAppGiB: number | null
  memoryWiredGiB: number | null
  diskReadMiBps: number | null
  diskWriteMiBps: number | null
  networkMiBps: number | null
  threads: number | null
  processes: number | null
}

type RunRecord = {
  id: string
  runNumber: number
  coreRun: string
  name: string
  appId: string
  scenario: string
  resolution: string
  duration: number
  startDate: string
  status: 'sampled' | 'metadata-only'
  samples: readonly SamplePoint[]
  stats: Record<string, MetricStat> | null
}

type AppInfo = {
  id: string
  name: string
  architecture: string
  icon: string
  color: string
  exportResolution: string
  version: string
  build: string
}

type ScenarioInfo = {
  id: string
  label: string
  shortLabel: string
}

type MetricDefinition = {
  key: keyof SamplePoint
  statKey: string
  label: string
  shortLabel: string
  unit: string
  digits: number
}

type ChartPoint = {
  time: number
  value: number
  runId: string
  appName: string
  color: string
}

type TooltipPayload = {
  value?: number
  name?: string
  color?: string
  payload?: ChartPoint & { label?: string; avg?: number | null; max?: number | null }
}

type TooltipProps = {
  active?: boolean
  payload?: TooltipPayload[]
}

type TimelineTooltipProps = TooltipProps & {
  metric: MetricDefinition
  locale: Locale
}

type MetricTooltipProps = TooltipProps & {
  locale: Locale
}

type TimelineSeries = {
  run: RunRecord
  app: AppInfo | undefined
  data: ChartPoint[]
}

type RankedStatRow = {
  app: AppInfo
  run: RunRecord | undefined
  cpu: number | null
  memory: number | null
}

type MetricBarStyle = CSSProperties & {
  '--bar-width': string
  '--bar-color': string
}

type YAxisDomain = [number, number]

type Locale = 'zh' | 'en'

const apps = benchmark.apps as readonly AppInfo[]
const runs = benchmark.runs as readonly RunRecord[]
const scenarios = benchmark.scenarios as readonly ScenarioInfo[]

const chartColors = {
  axis: 'var(--chart-axis)',
  cursor: 'var(--chart-cursor)',
  grid: 'var(--chart-grid)',
  hover: 'var(--chart-hover)',
  muted: 'var(--muted)',
  fallback: 'var(--ink)',
} as const

const copy = {
  zh: {
    sampledScope: '整机采样',
    runsSampled: (sampled: number, total: number) => `${sampled}/${total} runs sampled`,
    reportView: '完整报告',
    oneView: '一图版本',
    languageLabel: '语言',
    appVersions: '软件版本',
    exportPrefix: '导出',
    summaryMeta: '平均 / 最高 / 时长',
    sampledNodes: (count: number) => `${count} 节点`,
    missingSamples: '采样缺失',
    duration: '时长',
    averageCpu: '平均 CPU',
    peakCpu: '峰值 CPU',
    averageMemory: '平均内存',
    peakWrite: '峰值写入',
    resolution: '分辨率',
    sameSource: '同场景录制素材',
    missing: '缺失',
    notSampled: '未采样',
    dataNote: (names: string) =>
      `${names} 只有 run 时长，没有 Activity Monitor 系统采样表；RunIssues 记录为 Immediate 模式数据量过高，Instruments 丢弃了部分数据流，建议改用 Deferred 模式重新采样。`,
    timeline: '时间线',
    averageHighest: '平均 / 最高',
    countUnit: 'count',
    exportResolutionNote: '导出分辨率：ScreenCam 5K 60fps · Screen Studio 4K 60fps · Recordly 1080p 60fps',
    sampleNodes: '采样节点',
    noSamples: '无可用采样',
    conclusion: '结语',
    basedOnSamples: '基于可用系统采样',
    average: '平均',
    highest: '最高',
    oneTitle: 'CPU / 内存全景',
    oneSubtitle: '3 场景 · 3 软件 · 整机 Activity Monitor 采样',
    software: '软件',
    rankSoftware: '排名 / 软件',
    allTimelines: 'all cpu and memory timelines',
    cpuMemoryOverview: 'cpu and memory overview',
    appsLabel: '软件',
    tableTime: 'time',
    tableMemory: 'memory',
    tableRead: 'read',
    tableWrite: 'write',
    tableNetwork: 'network',
    tableThreads: 'threads',
    lowerThan: '低',
    conclusions: {
      record: (cpu: string, screenStudio: string, recordly: string) =>
        `录制：ScreenCam 平均 CPU ${cpu}，比 Screen Studio 低 ${screenStudio}%，比 Recordly 低 ${recordly}%。`,
      play: (cpu: string, screenStudio: string, recordly: string) =>
        `播放：ScreenCam 平均 CPU ${cpu}，比 Screen Studio 低 ${screenStudio}%，比 Recordly 低 ${recordly}%。`,
      export: (cpu: string, screenStudio: string, recordly: string, runs: string) =>
        `导出：ScreenCam 平均 CPU ${cpu}，比 Screen Studio 低 ${screenStudio}%，比 Recordly 低 ${recordly}%；耗时/规格：${runs}。`,
    },
  },
  en: {
    sampledScope: 'system sample',
    runsSampled: (sampled: number, total: number) => `${sampled}/${total} runs sampled`,
    reportView: 'Full report',
    oneView: 'One-page',
    languageLabel: 'Language',
    appVersions: 'app versions',
    exportPrefix: 'Export',
    summaryMeta: 'Average / Peak / Duration',
    sampledNodes: (count: number) => `${count} samples`,
    missingSamples: 'Missing samples',
    duration: 'Duration',
    averageCpu: 'Avg CPU',
    peakCpu: 'Peak CPU',
    averageMemory: 'Avg memory',
    peakWrite: 'Peak write',
    resolution: 'Resolution',
    sameSource: 'Same scenario source',
    missing: 'Missing',
    notSampled: 'Not sampled',
    dataNote: (names: string) =>
      `${names} only includes run duration and no Activity Monitor system sample table. RunIssues indicates Immediate mode produced too much data and Instruments dropped some streams; re-sampling in Deferred mode is recommended.`,
    timeline: 'Timeline',
    averageHighest: 'Average / Peak',
    countUnit: 'count',
    exportResolutionNote: 'Export resolution: ScreenCam 5K 60fps · Screen Studio 4K 60fps · Recordly 1080p 60fps',
    sampleNodes: 'Sample Nodes',
    noSamples: 'No samples',
    conclusion: 'Conclusion',
    basedOnSamples: 'Based on available system samples',
    average: 'Average',
    highest: 'Peak',
    oneTitle: 'CPU / Memory Overview',
    oneSubtitle: '3 scenarios · 3 apps · whole-system Activity Monitor sampling',
    software: 'App',
    rankSoftware: 'Rank / App',
    allTimelines: 'all cpu and memory timelines',
    cpuMemoryOverview: 'cpu and memory overview',
    appsLabel: 'apps',
    tableTime: 'time',
    tableMemory: 'memory',
    tableRead: 'read',
    tableWrite: 'write',
    tableNetwork: 'network',
    tableThreads: 'threads',
    lowerThan: 'lower',
    conclusions: {
      record: (cpu: string, screenStudio: string, recordly: string) =>
        `Recording: ScreenCam averaged ${cpu} CPU, ${screenStudio}% lower than Screen Studio and ${recordly}% lower than Recordly.`,
      play: (cpu: string, screenStudio: string, recordly: string) =>
        `Playback: ScreenCam averaged ${cpu} CPU, ${screenStudio}% lower than Screen Studio and ${recordly}% lower than Recordly.`,
      export: (cpu: string, screenStudio: string, recordly: string, runs: string) =>
        `Export: ScreenCam averaged ${cpu} CPU, ${screenStudio}% lower than Screen Studio and ${recordly}% lower than Recordly. Duration/specs: ${runs}.`,
    },
  },
} as const

const scenarioCopy: Record<string, Record<Locale, { label: string; shortLabel: string }>> = {
  record: {
    zh: { label: '屏幕录制', shortLabel: '录制' },
    en: { label: 'Recording', shortLabel: 'Record' },
  },
  play: {
    zh: { label: '预览播放', shortLabel: '播放' },
    en: { label: 'Playback', shortLabel: 'Play' },
  },
  export: {
    zh: { label: '导出', shortLabel: '导出' },
    en: { label: 'Export', shortLabel: 'Export' },
  },
}

const metricCopy: Record<keyof SamplePoint, Partial<Record<Locale, { label: string; shortLabel: string }>>> = {
  cpuTotal: {
    zh: { label: 'CPU 总量', shortLabel: 'CPU' },
    en: { label: 'Total CPU', shortLabel: 'CPU' },
  },
  memoryUsedGiB: {
    zh: { label: '内存占用', shortLabel: '内存' },
    en: { label: 'Memory Used', shortLabel: 'Memory' },
  },
  diskWriteMiBps: {
    zh: { label: '磁盘写入', shortLabel: '写入' },
    en: { label: 'Disk Write', shortLabel: 'Write' },
  },
  diskReadMiBps: {
    zh: { label: '磁盘读取', shortLabel: '读取' },
    en: { label: 'Disk Read', shortLabel: 'Read' },
  },
  networkMiBps: {
    zh: { label: '网络吞吐', shortLabel: '网络' },
    en: { label: 'Network', shortLabel: 'Network' },
  },
  threads: {
    zh: { label: '线程数', shortLabel: '线程' },
    en: { label: 'Threads', shortLabel: 'Threads' },
  },
  progress: {},
  time: {},
  cpuUser: {},
  cpuSystem: {},
  memoryAppGiB: {},
  memoryWiredGiB: {},
  processes: {},
}

const metrics: readonly MetricDefinition[] = [
  { key: 'cpuTotal', statKey: 'cpuTotal', label: 'CPU 总量', shortLabel: 'CPU', unit: '%', digits: 0 },
  {
    key: 'memoryUsedGiB',
    statKey: 'memoryUsedGiB',
    label: '内存占用',
    shortLabel: '内存',
    unit: 'GiB',
    digits: 1,
  },
  {
    key: 'diskWriteMiBps',
    statKey: 'diskWriteMiBps',
    label: '磁盘写入',
    shortLabel: '写入',
    unit: 'MiB/s',
    digits: 1,
  },
  {
    key: 'diskReadMiBps',
    statKey: 'diskReadMiBps',
    label: '磁盘读取',
    shortLabel: '读取',
    unit: 'MiB/s',
    digits: 1,
  },
  {
    key: 'networkMiBps',
    statKey: 'networkMiBps',
    label: '网络吞吐',
    shortLabel: '网络',
    unit: 'MiB/s',
    digits: 1,
  },
  { key: 'threads', statKey: 'threads', label: '线程数', shortLabel: '线程', unit: '', digits: 0 },
]

const getInitialLocale = (): Locale => {
  if (typeof navigator === 'undefined') return 'zh'
  return navigator.language.toLowerCase().startsWith('zh') ? 'zh' : 'en'
}

const numberLocale = (locale: Locale) => (locale === 'zh' ? 'zh-CN' : 'en-US')

const scenarioLabel = (scenario: ScenarioInfo | string, locale: Locale) => {
  const id = typeof scenario === 'string' ? scenario : scenario.id
  const fallback = typeof scenario === 'string' ? scenario : scenario.label
  return scenarioCopy[id]?.[locale].label ?? fallback
}

const metricLabel = (metric: MetricDefinition, locale: Locale) =>
  metricCopy[metric.key]?.[locale]?.label ?? metric.label

const metricShortLabel = (metric: MetricDefinition, locale: Locale) =>
  metricCopy[metric.key]?.[locale]?.shortLabel ?? metric.shortLabel

const formatNumber = (value: number | null | undefined, digits = 1, locale: Locale = 'zh') => {
  if (value === null || value === undefined) return copy[locale].missing
  return new Intl.NumberFormat(numberLocale(locale), {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  }).format(value)
}

const formatMetric = (
  value: number | null | undefined,
  metric: MetricDefinition,
  locale: Locale = 'zh',
  fallback: string = copy[locale].missing,
) => {
  if (value === null || value === undefined) return fallback
  const formatted = formatNumber(value, metric.digits, locale)
  if (metric.unit === '%') return `${formatted}%`
  return metric.unit ? `${formatted} ${metric.unit}` : formatted
}

const formatAxisTick = (value: number, metric: MetricDefinition, locale: Locale = 'zh') => {
  const formatted = formatNumber(value, metric.digits, locale)
  if (metric.unit === '%') return `${formatted}%`
  return metric.unit ? `${formatted} ${metric.unit}` : formatted
}

const formatDuration = (value: number, locale: Locale = 'zh') => `${formatNumber(value, 2, locale)} s`

const appById = (id: string) => apps.find((app) => app.id === id)

const getStat = (run: RunRecord, metric: MetricDefinition, field: keyof MetricStat) =>
  run.stats?.[metric.statKey]?.[field] ?? null

const getRun = (appId: string, scenarioId: string) =>
  runs.find((run) => run.appId === appId && run.scenario === scenarioId)

const pctLower = (base: number | null | undefined, compare: number | null | undefined) => {
  if (!base || !compare) return null
  return Math.max(0, (1 - base / compare) * 100)
}

const focusMetrics = metrics.filter((metric) => metric.key === 'cpuTotal' || metric.key === 'memoryUsedGiB')

const getTimelineSeries = (scenarioId: string, metric: MetricDefinition): TimelineSeries[] =>
  apps
    .map((app) => getRun(app.id, scenarioId))
    .filter((run): run is RunRecord => Boolean(run))
    .filter((run) => run.status === 'sampled')
    .map((run) => {
      const app = appById(run.appId)
      return {
        run,
        app,
        data: run.samples
          .map((sample) => {
            const value = sample[metric.key]
            if (typeof value !== 'number') return null
            return {
              time: sample.time,
              value,
              runId: run.id,
              appName: app?.name ?? run.appId,
              color: app?.color ?? chartColors.fallback,
            }
          })
          .filter((point): point is ChartPoint => Boolean(point)),
      }
    })

const compareNullable = (left: number | null, right: number | null) => {
  if (left === null && right === null) return 0
  if (left === null) return 1
  if (right === null) return -1
  return left - right
}

const getRankedStatRows = (scenarioId: string): RankedStatRow[] =>
  apps
    .map((app) => {
      const run = getRun(app.id, scenarioId)
      return {
        app,
        run,
        cpu: run?.stats?.cpuTotal.avg ?? null,
        memory: run?.stats?.memoryUsedGiB.avg ?? null,
      }
    })
    .sort((left, right) => compareNullable(left.cpu, right.cpu) || compareNullable(left.memory, right.memory))

const maxValue = (values: Array<number | null>) => {
  const numericValues = values.filter((value): value is number => typeof value === 'number')
  return numericValues.length ? Math.max(...numericValues) : 0
}

const metricBarStyle = (value: number | null, max: number, color: string): MetricBarStyle => ({
  '--bar-width': value !== null && max > 0 ? `${Math.max(6, (value / max) * 100)}%` : '0%',
  '--bar-color': color,
})

const getTimelineValues = (timelineSeries: TimelineSeries[]) =>
  timelineSeries.flatMap(({ data }) => data.map((point) => point.value)).filter((value) => Number.isFinite(value))

const getAreaYAxisDomain = (metric: MetricDefinition, timelineSeries: TimelineSeries[]): YAxisDomain | undefined => {
  if (metric.key !== 'memoryUsedGiB') return undefined

  const values = getTimelineValues(timelineSeries)
  if (values.length === 0) return undefined

  const min = Math.min(...values)
  const max = Math.max(...values)
  const spread = Math.max(max - min, 1)
  const padding = Math.max(spread * 0.18, 0.6)
  const lower = Math.max(0, Math.floor((min - padding) * 2) / 2)
  const upper = Math.ceil((max + padding) * 2) / 2

  return [lower, upper]
}

const TimelineTooltip = ({ active, payload, metric, locale }: TimelineTooltipProps) => {
  if (!active || !payload?.length) return null
  const point = payload[0].payload
  if (!point) return null

  return (
    <div className="chart-tooltip">
      <strong>{point.appName}</strong>
      <span>{formatDuration(point.time, locale)}</span>
      <span>{formatMetric(point.value, metric, locale)}</span>
    </div>
  )
}

const MetricTooltip = ({ active, payload, locale }: MetricTooltipProps) => {
  if (!active || !payload?.length) return null
  const point = payload[0].payload
  if (!point) return null

  return (
    <div className="chart-tooltip">
      <strong>{point.label}</strong>
      <span>
        {copy[locale].average} {formatNumber(point.avg, 2, locale)}
      </span>
      <span>
        {copy[locale].highest} {formatNumber(point.max, 2, locale)}
      </span>
    </div>
  )
}

const OneMetricChart = ({ scenario, metric, locale }: { scenario: ScenarioInfo; metric: MetricDefinition; locale: Locale }) => {
  const timelineSeries = getTimelineSeries(scenario.id, metric)
  const yAxisDomain = getAreaYAxisDomain(metric, timelineSeries)

  return (
    <article className="one-chart">
      <div className="one-chart-title">
        <h2>{scenarioLabel(scenario, locale)}</h2>
        <span>{metricLabel(metric, locale)}</span>
      </div>
      <ResponsiveContainer width="100%" height={232}>
        <AreaChart margin={{ top: 4, right: 8, bottom: 2, left: 0 }}>
          <defs>
            {timelineSeries.map(({ run, app }) => (
              <linearGradient
                key={`one-gradient-${metric.key}-${run.id}`}
                id={`one-gradient-${metric.key}-${run.id}`}
                x1="0"
                x2="0"
                y1="0"
                y2="1"
              >
                <stop offset="0%" stopColor={app?.color} stopOpacity={0.24} />
                <stop offset="72%" stopColor={app?.color} stopOpacity={0.07} />
                <stop offset="100%" stopColor={app?.color} stopOpacity={0} />
              </linearGradient>
            ))}
          </defs>
          <CartesianGrid stroke={chartColors.grid} strokeDasharray="3 5" />
          <XAxis
            type="number"
            dataKey="time"
            name="time"
            tickLine={false}
            tick={{ fontSize: 10, fill: chartColors.muted }}
            tickMargin={3}
            axisLine={{ stroke: chartColors.axis }}
            tickFormatter={(value) => `${Math.round(Number(value))}s`}
          />
          <YAxis
            type="number"
            dataKey="value"
            name={metricLabel(metric, locale)}
            width={metric.unit === '%' ? 48 : 62}
            tickLine={false}
            tick={{ fontSize: 10, fill: chartColors.muted }}
            tickMargin={3}
            axisLine={{ stroke: chartColors.axis }}
            tickFormatter={(value) => formatAxisTick(Number(value), metric, locale)}
            domain={yAxisDomain}
          />
          <Tooltip content={<TimelineTooltip metric={metric} locale={locale} />} cursor={{ stroke: chartColors.cursor, strokeDasharray: '3 3' }} />
          {timelineSeries.map(({ run, app, data }) => (
            <Area
              key={run.id}
              name={app?.name}
              data={data}
              dataKey="value"
              type="monotone"
              stroke={app?.color}
              strokeWidth={2}
              fill={`url(#one-gradient-${metric.key}-${run.id})`}
              fillOpacity={1}
              dot={false}
              activeDot={false}
              connectNulls
              isAnimationActive
              animationDuration={700}
            />
          ))}
        </AreaChart>
      </ResponsiveContainer>
    </article>
  )
}

const OnePageView = ({ locale }: { locale: Locale }) => {
  const cpuMetric = metrics[0]
  const memoryMetric = metrics[1]

  return (
    <>
      <section className="one-hero">
        <div>
          <h2>{copy[locale].oneTitle}</h2>
          <span>{copy[locale].oneSubtitle}</span>
        </div>
        <div className="one-legend" aria-label={copy[locale].appsLabel}>
          {apps.map((app) => (
            <span key={app.id} style={{ '--app-color': app.color } as CSSProperties}>
              <img src={app.icon} alt="" />
              {app.name}
            </span>
          ))}
        </div>
      </section>

      <section className="one-stats" aria-label={copy[locale].cpuMemoryOverview}>
        {scenarios.map((scenario) => (
          <article className="one-stat-column" key={scenario.id}>
            <h2>{scenarioLabel(scenario, locale)}</h2>
            <div className="one-stat-header">
              <span>{copy[locale].rankSoftware}</span>
              <span>{copy[locale].averageCpu}</span>
              <span>{copy[locale].averageMemory}</span>
            </div>
            {(() => {
              const rows = getRankedStatRows(scenario.id)
              const maxCpu = maxValue(rows.map((row) => row.cpu))
              const maxMemory = maxValue(rows.map((row) => row.memory))

              return rows.map((row, index) => (
                <div className="one-stat-row" key={`${scenario.id}-${row.app.id}`} style={{ borderLeftColor: row.app.color }}>
                  <span className="one-stat-app">
                    <b>{index + 1}</b>
                    <img src={row.app.icon} alt="" />
                    <span className="one-stat-name">
                      {row.app.name}
                      {scenario.id === 'export' && (
                        <em className="one-export-resolution">({row.run?.resolution ?? row.app.exportResolution})</em>
                      )}
                    </span>
                  </span>
                  <span className="one-stat-bar" style={metricBarStyle(row.cpu, maxCpu, row.app.color)}>
                    <strong>{formatMetric(row.cpu, cpuMetric, locale, copy[locale].notSampled)}</strong>
                  </span>
                  <span className="one-stat-bar" style={metricBarStyle(row.memory, maxMemory, row.app.color)}>
                    <strong>{formatMetric(row.memory, memoryMetric, locale, copy[locale].notSampled)}</strong>
                  </span>
                </div>
              ))
            })()}
          </article>
        ))}
      </section>

      <section className="one-chart-grid" aria-label={copy[locale].allTimelines}>
        {focusMetrics.flatMap((metric) =>
          scenarios.map((scenario) => (
            <OneMetricChart key={`${metric.key}-${scenario.id}`} scenario={scenario} metric={metric} locale={locale} />
          )),
        )}
      </section>

      <p className="resolution-note one-note">{copy[locale].exportResolutionNote}</p>
    </>
  )
}

function App() {
  const [locale, setLocale] = useState<Locale>(getInitialLocale)
  const [viewMode, setViewMode] = useState<'report' | 'one'>('one')
  const [scenarioId, setScenarioId] = useState('record')
  const [metricKey, setMetricKey] = useState<keyof SamplePoint>('cpuTotal')
  const [selectedRunId, setSelectedRunId] = useState('screencam-record')
  const c = copy[locale]

  useEffect(() => {
    document.documentElement.lang = locale === 'zh' ? 'zh-CN' : 'en'
  }, [locale])

  const selectedScenario = scenarios.find((scenario) => scenario.id === scenarioId) ?? scenarios[0]
  const selectedMetric = metrics.find((metric) => metric.key === metricKey) ?? metrics[0]

  const selectedRuns = apps
    .map((app) => getRun(app.id, scenarioId))
    .filter((run): run is RunRecord => Boolean(run))
  const sampledRuns = selectedRuns.filter((run) => run.status === 'sampled')
  const metadataOnlyRuns = selectedRuns.filter((run) => run.status !== 'sampled')
  const selectedTableRun = sampledRuns.find((run) => run.id === selectedRunId) ?? sampledRuns[0]

  const isOnePage = viewMode === 'one'
  const timelineSeries = getTimelineSeries(scenarioId, selectedMetric)
  const selectedYAxisDomain = getAreaYAxisDomain(selectedMetric, timelineSeries)

  const statBars = selectedRuns.map((run) => {
    const app = appById(run.appId)
    return {
      label: app?.name ?? run.appId,
      color: app?.color ?? chartColors.fallback,
      avg: getStat(run, selectedMetric, 'avg'),
      max: getStat(run, selectedMetric, 'max'),
    }
  })

  const scRecordCpu = getRun('screencam', 'record')?.stats?.cpuTotal.avg
  const ssRecordCpu = getRun('screenstudio', 'record')?.stats?.cpuTotal.avg
  const recRecordCpu = getRun('recordly', 'record')?.stats?.cpuTotal.avg
  const scPlayCpu = getRun('screencam', 'play')?.stats?.cpuTotal.avg
  const ssPlayCpu = getRun('screenstudio', 'play')?.stats?.cpuTotal.avg
  const recPlayCpu = getRun('recordly', 'play')?.stats?.cpuTotal.avg
  const scExport = getRun('screencam', 'export')
  const ssExport = getRun('screenstudio', 'export')
  const recExport = getRun('recordly', 'export')
  const recordVsScreenStudio = pctLower(scRecordCpu, ssRecordCpu)
  const recordVsRecordly = pctLower(scRecordCpu, recRecordCpu)
  const playVsScreenStudio = pctLower(scPlayCpu, ssPlayCpu)
  const playVsRecordly = pctLower(scPlayCpu, recPlayCpu)
  const exportVsScreenStudio = pctLower(scExport?.stats?.cpuTotal.avg, ssExport?.stats?.cpuTotal.avg)
  const exportVsRecordly = pctLower(scExport?.stats?.cpuTotal.avg, recExport?.stats?.cpuTotal.avg)
  const exportRuns = apps
    .map((app) => getRun(app.id, 'export'))
    .filter((run): run is RunRecord => Boolean(run))
    .map((run) => `${appById(run.appId)?.name} ${run.resolution}/${formatDuration(run.duration, locale)}`)
    .join(' · ')
  const sourceTraceName = benchmark.sourceTrace.split('/').pop() ?? 'trace'
  const conclusions = [
    c.conclusions.record(
      formatMetric(scRecordCpu, metrics[0], locale),
      formatNumber(recordVsScreenStudio, 1, locale),
      formatNumber(recordVsRecordly, 1, locale),
    ),
    c.conclusions.play(
      formatMetric(scPlayCpu, metrics[0], locale),
      formatNumber(playVsScreenStudio, 1, locale),
      formatNumber(playVsRecordly, 1, locale),
    ),
    c.conclusions.export(
      formatMetric(scExport?.stats?.cpuTotal.avg, metrics[0], locale),
      formatNumber(exportVsScreenStudio, 1, locale),
      formatNumber(exportVsRecordly, 1, locale),
      exportRuns,
    ),
  ]

  return (
    <main className={`benchmark-page${isOnePage ? ' one-page' : ''}`}>
      <header className="report-header">
        <div>
          <p className="eyebrow">
            {sourceTraceName} · Activity Monitor · {c.sampledScope}
          </p>
          <h1>ScreenCam Benchmark</h1>
        </div>
        <div className="header-actions">
          <div className="environment">
            <span>{benchmark.environment.device}</span>
            <span>{benchmark.environment.chip}</span>
            <span>{benchmark.environment.memory}</span>
            <span>{benchmark.environment.display}</span>
            <span>macOS {benchmark.environment.os}</span>
            <span>{c.runsSampled(benchmark.dataQuality.sampledRuns, runs.length)}</span>
          </div>
          <div className="header-controls">
            <div className="view-switch" aria-label="view mode">
              <button
                type="button"
                className={viewMode === 'report' ? 'active' : ''}
                onClick={() => setViewMode('report')}
              >
                {c.reportView}
              </button>
              <button type="button" className={viewMode === 'one' ? 'active' : ''} onClick={() => setViewMode('one')}>
                {c.oneView}
              </button>
            </div>
            <div className="view-switch language-switch" aria-label={c.languageLabel}>
              <button type="button" className={locale === 'zh' ? 'active' : ''} onClick={() => setLocale('zh')}>
                中文
              </button>
              <button type="button" className={locale === 'en' ? 'active' : ''} onClick={() => setLocale('en')}>
                English
              </button>
            </div>
          </div>
        </div>
      </header>

      {isOnePage ? (
        <OnePageView locale={locale} />
      ) : (
        <>
          <section className="app-strip" aria-label={c.appVersions}>
            {apps.map((app) => (
              <div className="app-row" key={app.id}>
                <img src={app.icon} alt="" />
                <strong>{app.name}</strong>
                <span>{app.architecture}</span>
                <span>v{app.version}</span>
                <span>
                  {c.exportPrefix} {app.exportResolution}
                </span>
              </div>
            ))}
          </section>

          <nav className="scenario-tabs" aria-label="scenarios">
            {scenarios.map((scenario) => (
              <button
                type="button"
                key={scenario.id}
              className={scenario.id === scenarioId ? 'active' : ''}
              onClick={() => setScenarioId(scenario.id)}
            >
                {scenarioLabel(scenario, locale)}
              </button>
            ))}
          </nav>

      <section className="summary-section">
        <div className="section-title">
          <h2>{scenarioLabel(selectedScenario, locale)}</h2>
          <span>{c.summaryMeta}</span>
        </div>
        {metadataOnlyRuns.length > 0 && (
          <p className="data-note">{c.dataNote(metadataOnlyRuns.map((run) => appById(run.appId)?.name).join(' / '))}</p>
        )}

        <div className="run-grid">
          {selectedRuns.map((run) => {
            const app = appById(run.appId)
            return (
              <article className="run-cell" key={run.id}>
                <div className="run-heading">
                  <img src={app?.icon} alt="" />
                  <strong>{app?.name}</strong>
                  <span>{run.status === 'sampled' ? c.sampledNodes(run.samples.length) : c.missingSamples}</span>
                </div>
                {run.scenario === 'export' && (
                  <div className="export-highlight">
                    <div>
                      <span>{c.resolution}</span>
                      <strong>{run.resolution}</strong>
                    </div>
                    <div>
                      <span>{c.duration}</span>
                      <strong>{formatDuration(run.duration, locale)}</strong>
                    </div>
                  </div>
                )}
                <dl>
                  <div>
                    <dt>{c.duration}</dt>
                    <dd>{formatDuration(run.duration, locale)}</dd>
                  </div>
                  <div>
                    <dt>{c.averageCpu}</dt>
                    <dd>{formatMetric(run.stats?.cpuTotal.avg, metrics[0], locale, c.notSampled)}</dd>
                  </div>
                  <div>
                    <dt>{c.peakCpu}</dt>
                    <dd>{formatMetric(run.stats?.cpuTotal.max, metrics[0], locale, c.notSampled)}</dd>
                  </div>
                  <div>
                    <dt>{c.averageMemory}</dt>
                    <dd>{formatMetric(run.stats?.memoryUsedGiB.avg, metrics[1], locale, c.notSampled)}</dd>
                  </div>
                  <div>
                    <dt>{c.peakWrite}</dt>
                    <dd>{formatMetric(run.stats?.diskWriteMiBps.max, metrics[2], locale, c.notSampled)}</dd>
                  </div>
                  <div className={run.scenario === 'export' ? 'metric-highlight' : undefined}>
                    <dt>{c.resolution}</dt>
                    <dd>{run.scenario === 'export' ? run.resolution : c.sameSource}</dd>
                  </div>
                </dl>
              </article>
            )
          })}
        </div>
      </section>

      <section className="chart-section">
        <div className="chart-main">
          <div className="section-title">
            <h2>{c.timeline}</h2>
            <span>{metricLabel(selectedMetric, locale)}</span>
          </div>
          <div className="metric-tabs">
            {metrics.map((metric) => (
              <button
                type="button"
                key={metric.key}
                className={metric.key === metricKey ? 'active' : ''}
                onClick={() => setMetricKey(metric.key)}
              >
                {metricShortLabel(metric, locale)}
              </button>
            ))}
          </div>
          <div className="chart-frame timeline-frame">
            <div className="chart-legend" aria-label="timeline legend">
              {timelineSeries.map(({ run, app }) => (
                <span key={run.id}>
                  <i style={{ background: app?.color }} />
                  <img src={app?.icon} alt="" />
                  {app?.name}
                </span>
              ))}
            </div>
            <ResponsiveContainer width="100%" height={360}>
              <AreaChart margin={{ top: 4, right: 8, bottom: 4, left: 0 }}>
                <defs>
                  {timelineSeries.map(({ run, app }) => (
                    <linearGradient key={`gradient-${run.id}`} id={`gradient-${run.id}`} x1="0" x2="0" y1="0" y2="1">
                      <stop offset="0%" stopColor={app?.color} stopOpacity={0.28} />
                      <stop offset="72%" stopColor={app?.color} stopOpacity={0.08} />
                      <stop offset="100%" stopColor={app?.color} stopOpacity={0} />
                    </linearGradient>
                  ))}
                </defs>
                <CartesianGrid stroke={chartColors.grid} strokeDasharray="3 5" />
                <XAxis
                  type="number"
                  dataKey="time"
                  name="time"
                  tickLine={false}
                  tick={{ fontSize: 11, fill: chartColors.muted }}
                  tickMargin={4}
                  axisLine={{ stroke: chartColors.axis }}
                  tickFormatter={(value) => `${Math.round(Number(value))}s`}
                />
                <YAxis
                  type="number"
                  dataKey="value"
                  name={metricLabel(selectedMetric, locale)}
                  width={72}
                  tickLine={false}
                  tick={{ fontSize: 11, fill: chartColors.muted }}
                  tickMargin={4}
                  axisLine={{ stroke: chartColors.axis }}
                  tickFormatter={(value) => formatAxisTick(Number(value), selectedMetric, locale)}
                  domain={selectedYAxisDomain}
                />
                <Tooltip content={<TimelineTooltip metric={selectedMetric} locale={locale} />} cursor={{ stroke: chartColors.cursor, strokeDasharray: '3 3' }} />
                {timelineSeries.map(({ run, app, data }) => (
                  <Area
                    key={run.id}
                    name={app?.name}
                    data={data}
                    dataKey="value"
                    type="monotone"
                    stroke={app?.color}
                    strokeWidth={2.4}
                    fill={`url(#gradient-${run.id})`}
                    fillOpacity={1}
                    dot={false}
                    activeDot={false}
                    connectNulls
                    isAnimationActive
                    animationDuration={700}
                  />
                ))}
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="chart-side">
          <div className="section-title">
            <h2>{c.averageHighest}</h2>
            <span>{selectedMetric.unit || c.countUnit}</span>
          </div>
          <div className="chart-frame small">
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={statBars} margin={{ top: 12, right: 16, bottom: 24, left: 0 }}>
                <CartesianGrid stroke={chartColors.grid} vertical={false} />
                <XAxis
                  dataKey="label"
                  interval={0}
                  tickLine={false}
                  tick={{ fontSize: 11, fill: chartColors.muted }}
                  tickMargin={4}
                  axisLine={{ stroke: chartColors.axis }}
                  tickFormatter={(value) => String(value).replace('Screen Studio', 'Studio')}
                />
                <YAxis
                  width={78}
                  tickLine={false}
                  tick={{ fontSize: 11, fill: chartColors.muted }}
                  tickMargin={4}
                  axisLine={{ stroke: chartColors.axis }}
                  tickFormatter={(value) => formatAxisTick(Number(value), selectedMetric, locale)}
                />
                <Tooltip content={<MetricTooltip locale={locale} />} cursor={{ fill: chartColors.hover }} />
                <Bar dataKey="avg" name={c.average} animationDuration={650}>
                  {statBars.map((entry) => (
                    <Cell key={`avg-${entry.label}`} fill={entry.color} opacity={0.46} />
                  ))}
                </Bar>
                <Bar dataKey="max" name={c.highest} animationDuration={650}>
                  {statBars.map((entry) => (
                    <Cell key={`max-${entry.label}`} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="resolution-note">{c.exportResolutionNote}</p>
        </div>
      </section>

      <section className="nodes-section">
        <div className="section-title">
          <h2>{c.sampleNodes}</h2>
          <span>{selectedTableRun ? appById(selectedTableRun.appId)?.name : c.noSamples}</span>
        </div>
        <div className="run-tabs">
          {sampledRuns.map((run) => {
            const app = appById(run.appId)
            return (
              <button
                type="button"
                key={run.id}
                className={selectedTableRun?.id === run.id ? 'active' : ''}
                onClick={() => setSelectedRunId(run.id)}
              >
                <img src={app?.icon} alt="" />
                {app?.name}
              </button>
            )
          })}
        </div>
        <div className="node-table-wrap">
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>{c.tableTime}</th>
                <th>CPU</th>
                <th>{c.tableMemory}</th>
                <th>{c.tableRead}</th>
                <th>{c.tableWrite}</th>
                <th>{c.tableNetwork}</th>
                <th>{c.tableThreads}</th>
              </tr>
            </thead>
            <tbody>
              {selectedTableRun?.samples.map((sample, index) => (
                <tr key={`${selectedTableRun.id}-${sample.time}-${index}`}>
                  <td>{index + 1}</td>
                  <td>{formatDuration(sample.time, locale)}</td>
                  <td>{formatMetric(sample.cpuTotal, metrics[0], locale)}</td>
                  <td>{formatMetric(sample.memoryUsedGiB, metrics[1], locale)}</td>
                  <td>{formatMetric(sample.diskReadMiBps, metrics[3], locale)}</td>
                  <td>{formatMetric(sample.diskWriteMiBps, metrics[2], locale)}</td>
                  <td>{formatMetric(sample.networkMiBps, metrics[4], locale)}</td>
                  <td>{formatMetric(sample.threads, metrics[5], locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="conclusion-section">
        <div className="section-title">
          <h2>{c.conclusion}</h2>
          <span>{c.basedOnSamples}</span>
        </div>
        <ol>
          {conclusions.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ol>
      </section>
        </>
      )}
    </main>
  )
}

export default App
