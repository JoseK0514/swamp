/** The mark: an S made of three rules of a work sheet and two task squares. It takes the color of the words beside it. index.html has a copy for the browser tab. */
export const Mark = ({ className = 'size-8' }: { className?: string }) => (
  <svg viewBox="0 0 32 32" aria-hidden="true" className={`shrink-0 ${className}`} fill="currentColor"><path fillRule="evenodd" d="M0 0h32v32H0zM6 4v4h20V4zM6 9v4h4V9zM6 14v4h20v-4zM22 19v4h4v-4zM6 24v4h20v-4z" /></svg>
)
/** The name of the software. The business has its own name in Settings. */
export const Swamp = ({ className = '' }: { className?: string }) => <span className={`flex items-center gap-2.5 text-h2 font-bold ${className}`}><Mark />Swamp</span>
