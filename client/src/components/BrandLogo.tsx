import { useId, useState, type CSSProperties } from "react";
import { resolveLogo, type BrandSpec } from "@/lib/parserBrands";
import { NSTAX_LOGO_H, NSTAX_LOGO_VIEWBOX, NSTAX_LOGO_W, NSTAX_SYMBOL_CHECK, NSTAX_SYMBOL_RECEIPT, NSTAX_WORD_LETTERS } from "@/lib/nstaxLogoPaths";

/** Logo resmi bila ada, otherwise ikon/monogram. Tidak pernah menampilkan gambar rusak. */
export function BrandLogo({ spec, size = 44, wide, parser }: { spec: BrandSpec; size?: number; wide?: boolean; /** Kartu parser: ukuran diatur CSS (64px desktop, 56px mobile), lebar mengikuti spec.ratio. */ parser?: boolean }) {
  const [failed, setFailed] = useState(false);
  const url = resolveLogo(spec.asset);
  const Icon = spec.icon;
  const cls = `brand-logo${spec.round ? " is-round" : ""}${parser ? " is-parser" : ""}`;
  const style = (parser
    ? { "--logo-r": spec.ratio ?? 1.8 }
    : { width: wide ? Math.round(size * 1.3) : size, height: size, "--logo-h": `${size}px` }) as unknown as CSSProperties;
  return (
    <span className={cls} style={style} aria-hidden="true">
      {url && !failed ? (
        <img src={url} alt="" decoding="async" draggable={false} onError={() => setFailed(true)} />
      ) : Icon ? (
        <Icon size={parser ? 30 : Math.round(size * 0.5)} strokeWidth={1.8} />
      ) : (
        <span className="brand-monogram" style={{ fontSize: parser ? 28 : size * 0.44 }}>{spec.monogram ?? spec.name.charAt(0)}</span>
      )}
    </span>
  );
}

/** Simbol: kotak bergradasi membulat + struk bertanda centang. id gradasi dibuat unik per instance supaya tetap tampil walau SVG lain disembunyikan (display:none). */
function LogoSymbol() {
  const gid = `nxg${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  return (
    <>
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#3B82F6" />
          <stop offset="1" stopColor="#1D4ED8" />
        </linearGradient>
      </defs>
      <rect width="96" height="96" rx="28" fill={`url(#${gid})`} />
      <path d={NSTAX_SYMBOL_RECEIPT} fill="#fff" />
      <path d={NSTAX_SYMBOL_CHECK} fill="none" stroke="#2563EB" strokeWidth="7.5" strokeLinecap="round" strokeLinejoin="round" />
    </>
  );
}

/** Simbol NSTAX saja (favicon / area kecil). */
export function NstaxMark({ size = 34, className }: { size?: number; className?: string }) {
  return (
    <svg className={`nx-mark${className ? ` ${className}` : ""}`} width={size} height={size} viewBox="0 0 96 96" role="img" aria-label="NSTAX">
      <LogoSymbol />
    </svg>
  );
}

/** Logo horizontal NSTAX: simbol + wordmark (X beraksen biru). `height` dalam px. Prop `tagline` dipertahankan agar pemanggil lama tetap valid. */
export function NstaxLogo({ height = 40, className }: { height?: number; tagline?: boolean; className?: string }) {
  const ink = "var(--nx-logo-ink, #0F172A)";
  const accent = "var(--nx-logo-accent, #2563EB)";
  return (
    <svg className={`nx-logo${className ? ` ${className}` : ""}`} height={height} viewBox={NSTAX_LOGO_VIEWBOX} role="img" aria-label="NSTAX" style={{ width: "auto", aspectRatio: `${NSTAX_LOGO_W} / ${NSTAX_LOGO_H}` }}>
      <LogoSymbol />
      <g transform="translate(118 0)">
        {NSTAX_WORD_LETTERS.map((d, i) => <path key={i} d={d} fill={i === NSTAX_WORD_LETTERS.length - 1 ? accent : ink} />)}
      </g>
    </svg>
  );
}

/** Branding sidebar halaman parser: logo penuh saat lebar, ikon saja saat sidebar ciut (diatur CSS). */
export function SidebarBrand() {
  return (
    <div className="brand-lockup">
      <NstaxLogo className="brand-full" height={36} />
      <NstaxMark className="brand-icon" size={34} />
    </div>
  );
}
