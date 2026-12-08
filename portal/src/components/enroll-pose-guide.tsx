type Direction = "center" | "left" | "right" | "up" | "down";

type Pose = {
  direction: Direction;
  label: string;
  instruction: string;
  nudge: string;
};

// Slight turns only: the template averages these captures, so near-profile shots would dilute it.
// The preview is mirrored, so "your left" moves the face toward the screen's left.
export const ENROLMENT_POSES: readonly Pose[] = [
  {
    direction: "center",
    label: "Straight",
    instruction: "Look straight at the camera",
    nudge: "",
  },
  {
    direction: "left",
    label: "Left",
    instruction: "Turn your head slightly to your left",
    nudge: "[--nudge-x:-10px]",
  },
  {
    direction: "right",
    label: "Right",
    instruction: "Turn your head slightly to your right",
    nudge: "[--nudge-x:10px]",
  },
  {
    direction: "up",
    label: "Up",
    instruction: "Tilt your chin up a little",
    nudge: "[--nudge-y:-10px]",
  },
  {
    direction: "down",
    label: "Down",
    instruction: "Tilt your chin down a little",
    nudge: "[--nudge-y:10px]",
  },
];

const CX = 200;
const CY = 138;
const FACE_RX = 68;
const FACE_RY = 86;
const RING_GAP = 12;
const ARC_SPACING = 3;

type Turn = Exclude<Direction, "center">;

// Each turn lights the arc on the side the face moves toward. An SVG ellipse's stroke
// starts at 3 o'clock and runs clockwise; with pathLength 100 each quarter is 25,
// so the right arc starts at 87.5 and wraps through 3 o'clock.
const ARC_START: Record<Turn, number> = {
  right: 87.5,
  down: 12.5,
  left: 37.5,
  up: 62.5,
};

// Chevron anchor points just outside the oval, per direction.
const CHEVRON: Record<Turn, { x: number; y: number; rotate: number }> = {
  left: { x: CX - FACE_RX - RING_GAP - 22, y: CY, rotate: 180 },
  right: { x: CX + FACE_RX + RING_GAP + 22, y: CY, rotate: 0 },
  up: { x: CX, y: CY - FACE_RY - RING_GAP - 16, rotate: -90 },
  down: { x: CX, y: CY + FACE_RY + RING_GAP + 16, rotate: 90 },
};

function poseStrokeClass(index: number, step: number, idle: string): string {
  if (index < step) return "stroke-verified";
  if (index === step) return "stroke-signal motion-safe:animate-pulse";
  return idle;
}

type HeadGlyphProps = { nudge: string };

function HeadGlyph({ nudge }: HeadGlyphProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="h-6 w-6 shrink-0">
      <circle
        cx="12"
        cy="12"
        r="10"
        className="fill-none stroke-white/80"
        strokeWidth="1.5"
      />
      <g className={`guide-look ${nudge}`}>
        <circle cx="9" cy="10.5" r="1.1" className="fill-white" />
        <circle cx="15" cy="10.5" r="1.1" className="fill-white" />
        <path
          d="M12 12v2.5"
          className="stroke-white"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
}

type Props = {
  /** Number of photos already captured; the pose at this index is the one being asked for. */
  step: number;
};

export function EnrollPoseGuide({ step }: Props) {
  const pose = ENROLMENT_POSES[step];
  if (!pose) return null;

  const chevron = pose.direction === "center" ? null : CHEVRON[pose.direction];
  const centerIndex = ENROLMENT_POSES.findIndex(
    (p) => p.direction === "center",
  );

  return (
    <div className="pointer-events-none absolute inset-0">
      <svg
        viewBox="0 0 400 300"
        preserveAspectRatio="xMidYMid slice"
        className="h-full w-full"
        aria-hidden
      >
        <defs>
          <mask id="enroll-face-cutout">
            <rect width="400" height="300" fill="white" />
            <ellipse cx={CX} cy={CY} rx={FACE_RX} ry={FACE_RY} fill="black" />
          </mask>
        </defs>

        <rect
          width="400"
          height="300"
          className="fill-navy/55"
          mask="url(#enroll-face-cutout)"
        />

        <ellipse
          cx={CX}
          cy={CY}
          rx={FACE_RX}
          ry={FACE_RY}
          className={`fill-none transition-colors duration-300 ${poseStrokeClass(
            centerIndex,
            step,
            "stroke-white/70",
          )} ${pose.direction === "center" ? "guide-breathe" : ""}`}
          strokeWidth="2"
        />

        <g>
          {ENROLMENT_POSES.map((p, i) =>
            p.direction === "center" ? null : (
              <ellipse
                key={p.direction}
                cx={CX}
                cy={CY}
                rx={FACE_RX + RING_GAP}
                ry={FACE_RY + RING_GAP}
                pathLength={100}
                strokeDasharray={`${25 - ARC_SPACING} ${75 + ARC_SPACING}`}
                strokeDashoffset={-(ARC_START[p.direction] + ARC_SPACING / 2)}
                strokeWidth="5"
                strokeLinecap="round"
                className={`fill-none transition-colors duration-300 ${poseStrokeClass(i, step, "stroke-white/25")}`}
              />
            ),
          )}
        </g>

        {chevron && (
          <g
            transform={`translate(${chevron.x} ${chevron.y}) rotate(${chevron.rotate})`}
          >
            <g className="guide-nudge">
              <path
                d="M-10 -12 L2 0 L-10 12 M2 -12 L14 0 L2 12"
                className="fill-none stroke-signal"
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </g>
          </g>
        )}
      </svg>

      {/* Re-keyed on every capture so the flash replays. */}
      {step > 0 && (
        <div key={step} className="guide-flash absolute inset-0 bg-white" />
      )}

      <div className="absolute inset-x-0 bottom-3 flex justify-center px-3">
        <p
          aria-live="polite"
          className="flex items-center gap-2.5 rounded-full bg-navy/80 py-1.5 pl-2 pr-4 text-sm font-medium text-white backdrop-blur-sm"
        >
          <HeadGlyph nudge={pose.nudge} />
          <span>
            <span className="text-white/60">
              {step + 1}/{ENROLMENT_POSES.length}
            </span>{" "}
            {pose.instruction}
          </span>
        </p>
      </div>
    </div>
  );
}
