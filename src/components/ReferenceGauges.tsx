import { alpha } from "../lib/format";

/**
 * The diagnosis's signature drawn as lab-report reference bars: each Chicago v4.0 measure on its own
 * scale, the normal range shaded, the cut-offs marked and the range this diagnosis occupies in its colour.
 */

type Range = [number, number];

interface Scale {
  label: string;
  unit: string;
  min: number;
  max: number;
  log?: boolean;
  cuts: number[];
  normal: Range;
}

const SCALES: Record<string, Scale> = {
  irp4: { label: "IRP mediana", unit: "mmHg", min: 0, max: 40, cuts: [15], normal: [0, 15] },
  dci: { label: "DCI", unit: "mmHg·s·cm", min: 10, max: 20000, log: true, cuts: [100, 450, 8000], normal: [450, 8000] },
  distal_latency: { label: "Latência distal", unit: "s", min: 0, max: 10, cuts: [4.5], normal: [4.5, 10] },
  pressurization: { label: "Pressurização", unit: "% das deglutições", min: 0, max: 100, cuts: [20], normal: [0, 20] },
};

// Where each diagnosis sits on each scale; null: not measurable (no contraction).
const ZONES: Record<string, Record<string, Range | null>> = {
  normal_motility: { irp4: [0, 15], dci: [450, 8000], distal_latency: [4.5, 10] },
  ineffective_esophageal_motility: { irp4: [0, 15], dci: [10, 450], distal_latency: [4.5, 10] },
  absent_contractility: { irp4: [0, 15], dci: [10, 100], distal_latency: null },
  achalasia_type_i: { irp4: [15, 40], dci: [10, 100], pressurization: [0, 20] },
  achalasia_type_ii: { irp4: [15, 40], dci: [10, 100], pressurization: [20, 100] },
  egj_outflow_obstruction: { irp4: [15, 40], dci: [100, 8000], distal_latency: [4.5, 10] },
  hypercontractile_esophagus: { irp4: [0, 15], dci: [8000, 20000], distal_latency: [4.5, 10] },
};

const position = (scale: Scale, value: number) => {
  const v = Math.min(Math.max(value, scale.min), scale.max);
  const t = scale.log
    ? (Math.log10(v) - Math.log10(scale.min)) / (Math.log10(scale.max) - Math.log10(scale.min))
    : (v - scale.min) / (scale.max - scale.min);
  return `${(t * 100).toFixed(2)}%`;
};

const span = (scale: Scale, [lo, hi]: Range) => ({
  left: position(scale, lo),
  width: `calc(${position(scale, hi)} - ${position(scale, lo)})`,
});

const tick = (value: number) => value.toLocaleString("pt-BR");

interface ReferenceGaugesProps {
  slug: string;
  accent: string;
  signature: Record<string, string>;
}

export default function ReferenceGauges({ slug, accent, signature }: ReferenceGaugesProps) {
  const zones = ZONES[slug] ?? {};
  const metrics = Object.keys(signature).filter((key) => key in SCALES);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-mist">
        <span className="flex items-center gap-2">
          <span className="h-2 w-5 rounded-full bg-signal/20" aria-hidden="true" />
          faixa normal
        </span>
        <span className="flex items-center gap-2">
          <span className="h-2 w-5 rounded-full" style={{ background: accent }} aria-hidden="true" />
          este diagnóstico
        </span>
      </div>

      {metrics.map((key) => {
        const scale = SCALES[key]!;
        const zone = zones[key];
        return (
          <div key={key}>
            <div className="flex items-baseline justify-between gap-4">
              <span className="kicker">{scale.label}</span>
              <span className="numeral text-xs text-dim">{scale.unit}</span>
            </div>

            <div
              className="relative mt-3 h-2.5 rounded-full bg-ridge"
              role="img"
              aria-label={`${scale.label}: ${signature[key]}`}
            >
              <span className="absolute inset-y-0 rounded-full bg-signal/20" style={span(scale, scale.normal)} />
              {zone ? (
                <span
                  className="absolute -inset-y-[3px] rounded-full transition-all duration-500 ease-out"
                  style={{
                    ...span(scale, zone),
                    background: accent,
                    boxShadow: `0 0 0 3px ${alpha(accent, 0.18)}`,
                  }}
                />
              ) : (
                <span
                  className="absolute inset-0 rounded-full opacity-60"
                  style={{
                    background: `repeating-linear-gradient(135deg, ${alpha(accent, 0.55)} 0 4px, transparent 4px 9px)`,
                  }}
                />
              )}
              {scale.cuts.map((cut) => (
                <span
                  key={cut}
                  className="absolute -top-1.5 h-[calc(100%+12px)] w-px bg-chalk/40"
                  style={{ left: position(scale, cut) }}
                />
              ))}
            </div>

            <div className="relative mt-2 h-4">
              {scale.cuts.map((cut) => (
                <span
                  key={cut}
                  className="numeral absolute -translate-x-1/2 text-xs text-dim"
                  style={{ left: position(scale, cut) }}
                >
                  {tick(cut)}
                </span>
              ))}
            </div>

            <p className="mt-1.5 text-sm leading-snug text-chalk">{signature[key]}</p>
          </div>
        );
      })}
    </div>
  );
}
