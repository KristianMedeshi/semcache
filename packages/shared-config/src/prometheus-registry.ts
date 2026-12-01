interface HistogramState {
  buckets: number[];
  counts: number[];
  sum: number;
  count: number;
}

function escapeLabelValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');
}

export function formatLabels(labels: Record<string, string>): string {
  const entries = Object.entries(labels);
  if (entries.length === 0) return '';
  return `{${entries.map(([k, v]) => `${k}="${escapeLabelValue(v)}"`).join(',')}}`;
}

function labelsKey(labels: Record<string, string>): string {
  return Object.entries(labels)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join('\0');
}

/**
 * Lightweight in-memory Prometheus counter/histogram registry with text exposition rendering.
 */
export class PrometheusRegistry {
  private readonly counters = new Map<
    string,
    { help: string; series: Map<string, { labels: Record<string, string>; value: number }> }
  >();
  private readonly histograms = new Map<
    string,
    {
      help: string;
      buckets: number[];
      series: Map<string, { labels: Record<string, string>; state: HistogramState }>;
    }
  >();

  registerCounter(name: string, help: string): void {
    this.counters.set(name, { help, series: new Map() });
  }

  registerHistogram(name: string, help: string, buckets: number[]): void {
    this.histograms.set(name, { help, buckets, series: new Map() });
  }

  incCounter(name: string, labels: Record<string, string>, delta: number): void {
    const metric = this.counters.get(name);
    if (!metric) return;
    const key = labelsKey(labels);
    const existing = metric.series.get(key);
    if (existing) {
      existing.value += delta;
    } else {
      metric.series.set(key, { labels, value: delta });
    }
  }

  observeHistogram(name: string, labels: Record<string, string>, value: number): void {
    const metric = this.histograms.get(name);
    if (!metric) return;
    const key = labelsKey(labels);
    let entry = metric.series.get(key);
    if (!entry) {
      entry = {
        labels,
        state: {
          buckets: metric.buckets,
          counts: metric.buckets.map(() => 0),
          sum: 0,
          count: 0,
        },
      };
      metric.series.set(key, entry);
    }
    const { state } = entry;
    state.sum += value;
    state.count += 1;
    for (let i = 0; i < state.buckets.length; i += 1) {
      if (value <= (state.buckets[i] as number)) {
        state.counts[i] = (state.counts[i] as number) + 1;
      }
    }
  }

  renderMetrics(options?: {
    preambleLines?: string[];
    processLabels?: Record<string, string>;
  }): string {
    const lines: string[] = [...(options?.preambleLines ?? [])];
    const processLabels = options?.processLabels ?? {};
    const processLabelsSuffix = formatLabels(processLabels);

    for (const [name, metric] of this.counters.entries()) {
      lines.push(`# HELP ${name} ${metric.help}`);
      lines.push(`# TYPE ${name} counter`);
      for (const entry of metric.series.values()) {
        lines.push(`${name}${formatLabels(entry.labels)} ${entry.value}`);
      }
    }

    for (const [name, metric] of this.histograms.entries()) {
      lines.push(`# HELP ${name} ${metric.help}`);
      lines.push(`# TYPE ${name} histogram`);
      for (const entry of metric.series.values()) {
        const { buckets, counts, sum, count } = entry.state;
        for (let i = 0; i < buckets.length; i += 1) {
          lines.push(
            `${name}_bucket${formatLabels({ ...entry.labels, le: String(buckets[i]) })} ${counts[i]}`,
          );
        }
        lines.push(`${name}_bucket${formatLabels({ ...entry.labels, le: '+Inf' })} ${count}`);
        lines.push(`${name}_sum${formatLabels(entry.labels)} ${sum}`);
        lines.push(`${name}_count${formatLabels(entry.labels)} ${count}`);
      }
    }

    const mem = process.memoryUsage();
    const cpu = process.cpuUsage();
    const cpuSeconds = (cpu.user + cpu.system) / 1_000_000;
    lines.push('# HELP process_resident_memory_bytes Resident memory size in bytes.');
    lines.push('# TYPE process_resident_memory_bytes gauge');
    lines.push(`process_resident_memory_bytes${processLabelsSuffix} ${mem.rss}`);
    lines.push('# HELP process_cpu_seconds_total Total user and system CPU time spent in seconds.');
    lines.push('# TYPE process_cpu_seconds_total counter');
    lines.push(`process_cpu_seconds_total${processLabelsSuffix} ${cpuSeconds.toFixed(6)}`);
    lines.push('# HELP process_uptime_seconds Process uptime in seconds.');
    lines.push('# TYPE process_uptime_seconds gauge');
    lines.push(`process_uptime_seconds${processLabelsSuffix} ${process.uptime().toFixed(3)}`);

    return `${lines.join('\n')}\n`;
  }
}
