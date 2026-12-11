import { cn } from '@/lib/utils';

/*
 * The cursor-and-curve icon that used to sit next to the "Lottie AI" link in
 * app/(home)/work.tsx, before the Lottie AI logo replaced it. Kept here, as
 * it was: inside a `group` link, hovering swoops the cursor
 * (`cursor-swoop` in globals.css). Not used anywhere right now.
 */
export function LottieCursorIcon({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn('size-6.5 mr-0.75 shrink-0', className)}
    >
      <path
        className="origin-center group-hover:animate-[cursor-swoop_750ms_cubic-bezier(0.65,0.05,0.36,1)_1] motion-reduce:animate-none fill-primary/25"
        d="M12.034 12.681a.498.498 0 0 1 .647-.647l9 3.5a.5.5 0 0 1-.033.943l-3.444 1.068a1 1 0 0 0-.66.66l-1.067 3.443a.5.5 0 0 1-.943.033z"
      />
      <path d="M5 17A12 12 0 0 1 17 5" />
      <circle cx="19" cy="5" r="2" />
      <circle cx="5" cy="19" r="2" />
    </svg>
  );
}

export default LottieCursorIcon;
