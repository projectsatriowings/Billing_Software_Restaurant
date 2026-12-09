import type { OrderStage } from "@/lib/order";

/**
 * Original mini-chef mascot drawn in SVG. Each order stage has its own pose:
 *  placed  – reading the order ticket and writing it down
 *  cooking – tossing the wok over the flames
 *  ready   – presenting the plate and lifting the cloche
 *  served  – waving, with little hearts
 * Animations live in globals.css under `.chef`.
 */
export function ChefAvatar({ pose }: { pose: OrderStage }) {
  const happy = pose === "ready" || pose === "served";

  return (
    <svg className="chef block h-full w-full" viewBox="0 0 160 160" aria-hidden="true">
      <defs>
        <radialGradient id="chefBg" cx="50%" cy="38%" r="72%">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="1" style={{ stopColor: "var(--color-chef-bg)" }} />
        </radialGradient>
        <linearGradient id="clocheG" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="1" stopColor="#BFC6D0" />
        </linearGradient>
      </defs>

      {/* kitchen backdrop */}
      <rect width="160" height="160" fill="url(#chefBg)" />
      <g opacity=".5" strokeWidth="1" style={{ stroke: "var(--color-chef-line)" }}>
        <path d="M0 40h160M0 62h160M30 0v40M70 0v40M110 0v40M150 0v40" />
      </g>
      <g fill="none" strokeWidth="2.2" strokeLinecap="round" opacity=".7" style={{ stroke: "var(--color-chef-tool)" }}>
        <path d="M22 18v22" />
        <circle cx="22" cy="46" r="6" />
        <path d="M138 18v20" />
        <path d="M133 38h10l-2 12h-6z" stroke="none" style={{ fill: "var(--color-chef-tool)" }} />
      </g>

      {pose === "cooking" && (
        <g fill="none" stroke="#C9A58A" strokeWidth="2.6" strokeLinecap="round">
          <path className="puff" d="M120 108 q-4 -6 0 -12 q4 -6 0 -12" />
          <path className="puff p2" d="M131 110 q-4 -6 0 -12 q4 -6 0 -12" />
          <path className="puff p3" d="M110 110 q-4 -6 0 -12 q4 -6 0 -12" />
        </g>
      )}

      <g transform="translate(0 -7)">
        <g className="bob">
          {/* body */}
          <path d="M38 166 C38 130 56 116 80 116 C104 116 122 130 122 166 Z" fill="#fff" stroke="#EADBCB" strokeWidth="1.5" />
          <path d="M80 128 V166" stroke="#EADBCB" strokeWidth="1.2" />
          <g fill="#D9CBBE">
            <circle cx="73" cy="136" r="1.9" />
            <circle cx="87" cy="136" r="1.9" />
            <circle cx="73" cy="148" r="1.9" />
            <circle cx="87" cy="148" r="1.9" />
          </g>
          <rect x="73" y="104" width="14" height="14" rx="5" fill="#EDB48C" />
          <path d="M68 115 L92 115 L80 129 Z" fill="#E8432E" />

          {/* head */}
          <circle cx="53" cy="88" r="6" fill="#F0BC93" />
          <circle cx="107" cy="88" r="6" fill="#F0BC93" />
          <circle cx="80" cy="84" r="28" fill="#F6C9A3" />
          <path d="M53 80 Q56 64 80 64 Q104 64 107 80 Q96 71 80 73 Q64 71 53 80 Z" fill="#4A2E22" />

          {/* chef hat */}
          <path d="M57 60 C44 54 47 34 62 35 C61 20 80 14 87 26 C95 15 115 24 107 39 C118 44 113 60 103 60 Z" fill="#fff" stroke="#E3D5C6" strokeWidth="1.5" />
          <rect x="55" y="56" width="50" height="13" rx="5" fill="#fff" stroke="#E3D5C6" strokeWidth="1.5" />

          {/* face */}
          <path d="M64 79 q5 -3 10 0 M86 79 q5 -3 10 0" stroke="#4A2E22" strokeWidth="2" fill="none" strokeLinecap="round" />
          {happy ? (
            <path d="M65.5 89 q4.5 -5 9 0 M85.5 89 q4.5 -5 9 0" stroke="#3A2418" strokeWidth="2.6" fill="none" strokeLinecap="round" />
          ) : (
            // looking down at the ticket while taking the order
            <g transform={pose === "placed" ? "translate(0 2)" : undefined}>
              <g className="eyes">
                <ellipse cx="70" cy="88" rx="3.3" ry="4.1" fill="#3A2418" />
                <ellipse cx="90" cy="88" rx="3.3" ry="4.1" fill="#3A2418" />
                <circle cx="71.2" cy="86.4" r="1.1" fill="#fff" />
                <circle cx="91.2" cy="86.4" r="1.1" fill="#fff" />
              </g>
            </g>
          )}
          <circle cx="63" cy="96" r="4.6" fill="#FF9C8A" opacity=".55" />
          <circle cx="97" cy="96" r="4.6" fill="#FF9C8A" opacity=".55" />
          {happy ? (
            <path d="M73 97 Q80 107 87 97 Z" fill="#B5473A" />
          ) : pose === "placed" ? (
            <ellipse cx="80" cy="100" rx="2.6" ry="2" fill="#9C3A2E" />
          ) : (
            <path d="M75 98 Q80 103 85 98" stroke="#9C3A2E" strokeWidth="2.2" fill="none" strokeLinecap="round" />
          )}
        </g>

        {pose === "placed" && <PlacedProps />}
        {pose === "cooking" && <CookingProps />}
        {pose === "ready" && <ReadyProps />}
        {pose === "served" && <ServedProps />}
      </g>
    </svg>
  );
}

function Arm({ d }: { d: string }) {
  return (
    <>
      <path d={d} stroke="#EADBCB" strokeWidth="14" fill="none" strokeLinecap="round" />
      <path d={d} stroke="#fff" strokeWidth="11.5" fill="none" strokeLinecap="round" />
    </>
  );
}

const Hand = ({ cx, cy }: { cx: number; cy: number }) => <circle cx={cx} cy={cy} r="6" fill="#F6C9A3" />;

function PlacedProps() {
  return (
    <>
      <g className="ticket">
        <Arm d="M52 124 Q50 140 62 146" />
        <rect x="60" y="122" width="38" height="34" rx="3" fill="#fff" stroke="#E3D5C6" strokeWidth="1.5" transform="rotate(-6 79 139)" />
        <g stroke="#E8B48C" strokeWidth="2" strokeLinecap="round" transform="rotate(-6 79 139)">
          <path d="M66 130h22M66 137h26M66 144h18" />
        </g>
        <path d="M60 122h38" stroke="#F4622E" strokeWidth="3" transform="rotate(-6 79 139)" />
        <Hand cx={62} cy={147} />
      </g>
      <g className="pencil">
        <Arm d="M108 124 Q116 138 104 142" />
        <path d="M100 146 L112 128" stroke="#FFB020" strokeWidth="4" strokeLinecap="round" />
        <path d="M100 146 L98.6 149" stroke="#4A2E22" strokeWidth="2" strokeLinecap="round" />
        <Hand cx={104} cy={142} />
      </g>
    </>
  );
}

function CookingProps() {
  return (
    <>
      <g fill="#FF8A1F">
        <path className="flame" d="M100 160 c-5 -6 -3 -12 0 -17 c3 5 5 11 0 17 z" />
        <path className="flame f2" d="M110 160 c-6 -7 -4 -15 0 -21 c4 6 6 14 0 21 z" fill="#FFB020" />
        <path className="flame f3" d="M120 160 c-5 -6 -3 -12 0 -17 c3 5 5 11 0 17 z" />
      </g>
      <g className="toss">
        <g className="bit"><circle cx="100" cy="128" r="3.6" fill="#4CAF50" /></g>
        <g className="bit b2"><rect x="106" y="123" width="7" height="6" rx="1.5" fill="#FF9F1C" /></g>
        <g className="bit b3"><circle cx="117" cy="128" r="3.2" fill="#E53935" /></g>
        <g className="bit b4"><circle cx="110" cy="130" r="2.6" fill="#FFD54F" /></g>
        <path d="M86 131 Q108 156 132 131 Z" fill="#34282A" />
        <ellipse cx="109" cy="131" rx="23" ry="3.6" fill="#4C3D40" />
        <path d="M131 131 L152 124" stroke="#5A4636" strokeWidth="5.5" strokeLinecap="round" />
        <Arm d="M114 122 Q128 134 142 128" />
        <Hand cx={144} cy={127} />
      </g>
      <g className="stir">
        <path d="M74 137 L100 127" stroke="#B07A4A" strokeWidth="3.5" strokeLinecap="round" />
        <rect x="97" y="122" width="9" height="7" rx="2" fill="#B07A4A" transform="rotate(-21 101 125)" />
        <Arm d="M50 124 Q56 140 72 138" />
        <Hand cx={74} cy={137} />
      </g>
    </>
  );
}

function Sparkles() {
  return (
    <g fill="#FFC24A">
      <path className="spark" d="M28 64 l2 -6 2 6 6 2 -6 2 -2 6 -2 -6 -6 -2z" />
      <path className="spark s2" d="M126 50 l1.6 -5 1.6 5 5 1.6 -5 1.6 -1.6 5 -1.6 -5 -5 -1.6z" />
      <path className="spark s3" d="M134 96 l2 -6 2 6 6 2 -6 2 -2 6 -2 -6 -6 -2z" />
      <path className="spark s4" d="M20 104 l1.6 -5 1.6 5 5 1.6 -5 1.6 -1.6 5 -1.6 -5 -5 -1.6z" />
    </g>
  );
}

function ReadyProps() {
  return (
    <>
      <Sparkles />
      <g className="plate">
        <Arm d="M54 122 Q46 138 50 146" />
        <Arm d="M106 122 Q114 138 110 146" />
        <ellipse cx="80" cy="147" rx="36" ry="7.5" fill="#fff" stroke="#E3D5C6" strokeWidth="1.5" />
        <path d="M58 146 Q80 116 102 146 Z" fill="#F2A93B" />
        <g fill="#fff" opacity=".85">
          <circle cx="72" cy="136" r="1.6" />
          <circle cx="84" cy="132" r="1.6" />
          <circle cx="90" cy="140" r="1.6" />
          <circle cx="77" cy="142" r="1.6" />
        </g>
        <g fill="#3FA34D">
          <circle cx="80" cy="129" r="2.2" />
          <circle cx="68" cy="142" r="1.8" />
          <circle cx="94" cy="143" r="1.8" />
        </g>
        <g className="cloche">
          <path d="M54 146 A26 25 0 0 1 106 146 Z" fill="url(#clocheG)" stroke="#AEB6C2" strokeWidth="1.2" />
          <path d="M62 136 A20 18 0 0 1 74 126" stroke="#fff" strokeWidth="2.5" fill="none" strokeLinecap="round" />
          <circle cx="80" cy="120" r="4" fill="#C9D0D9" stroke="#AEB6C2" strokeWidth="1" />
        </g>
        <Hand cx={49} cy={147} />
        <Hand cx={111} cy={147} />
      </g>
    </>
  );
}

function ServedProps() {
  return (
    <>
      <g fill="#F4622E">
        <path className="heart" d="M126 76 c-3 -4 -9 -1 -6 4 l6 6 6 -6 c3 -5 -3 -8 -6 -4z" />
        <path className="heart h2" d="M36 84 c-3 -4 -9 -1 -6 4 l6 6 6 -6 c3 -5 -3 -8 -6 -4z" />
      </g>
      <Arm d="M52 124 Q44 142 50 158" />
      <g className="wave">
        <Arm d="M108 124 Q124 120 128 100" />
        <Hand cx={129} cy={96} />
      </g>
    </>
  );
}
