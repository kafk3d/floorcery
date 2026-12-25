export const layer = {
  canvas: 'z-10',
  canvasRaised: 'z-20',
  panel: 'z-30',
  sidebar: 'z-40',
  header: 'z-50',
  popover: 'z-[60]',
  dialog: 'z-[70]',
  dialogPopover: 'z-[72]',
  guide: 'z-[65]',
  tooltip: 'z-[80]',
  toast: 'z-[90]',
};
const control =
  'btn inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border border-transparent font-medium whitespace-nowrap text-graphite transition-colors hover:bg-ink/[0.05] hover:text-ink disabled:pointer-events-none disabled:opacity-35 pointer-coarse:min-h-10 [&.on]:bg-accent-50 [&.on]:text-accent-700 [&.is-active]:bg-accent-50 [&.is-active]:text-accent-700 [&.danger]:text-red-600 [&.danger]:hover:bg-red-50 [&.primary]:border-ink [&.primary]:bg-ink [&.primary]:text-paper [&.primary]:hover:bg-graphite';

export const btnClass = `${control} h-8 px-3 text-[13px]`;
export const btnOutlineClass = `${btnClass} border-line! bg-paper hover:border-rule hover:bg-paper`;
export const btnIconClass = `${control} size-8 pointer-coarse:min-w-10`;
export const btnGhostClass = `${control} h-7 px-2 text-[12px] font-normal text-mute`;
export const btnRowClass = `${control} h-8 w-full justify-start px-2.5 text-[13px] font-normal [&_.app-icon]:text-mute [&.on_.app-icon]:text-accent-700 [&.danger_.app-icon]:text-red-600`;
export const btnToggleClass = `${btnRowClass} [&.on]:bg-transparent [&.on]:text-ink [&.on]:hover:bg-ink/[0.05]`;
export const btnNarrowClass = `${btnClass} narrow-only hidden! max-[1100px]:inline-flex!`;
export const floatingClass =
  'rounded-xl border border-line bg-paper/95 shadow-float backdrop-blur-md';
export const dividerClass = 'mx-0.5 h-5 w-px shrink-0 bg-line';
export const checkWrapperClass = 'relative inline-grid size-[18px] shrink-0 place-items-center';
export const checkInputClass =
  'peer absolute inset-0 z-10 m-0 h-full! w-full! cursor-pointer opacity-0 disabled:cursor-default';
export const checkMarkClass =
  'pointer-events-none grid size-full place-items-center rounded-[5px] border border-rule bg-paper text-white transition-colors peer-hover:border-accent-700 peer-checked:border-accent-700 peer-checked:bg-accent-700 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent-600 peer-disabled:opacity-40 [&>svg]:opacity-0 peer-checked:[&>svg]:opacity-100';
export const labelClass = 'font-mono text-[10.5px] tracking-wide text-faint uppercase';
export const inputClass =
  'h-8 w-full rounded-lg border border-line bg-paper px-2.5 text-[13px] text-ink tabular-nums transition-colors outline-none placeholder:text-faint hover:border-rule focus:border-accent-600 focus:ring-2 focus:ring-accent-600/15 pointer-coarse:text-base';
export const formClass =
  'form grid grid-cols-2 gap-x-3 gap-y-2.5 [&_input]:h-8 [&_input]:w-full [&_input]:rounded-lg [&_input]:border [&_input]:border-line [&_input]:bg-paper [&_input]:px-2.5 [&_input]:font-mono [&_input]:text-[12.5px] [&_input]:text-ink [&_input]:tabular-nums [&_input]:outline-none [&_input:focus]:border-accent-600 [&_input:focus]:ring-2 [&_input:focus]:ring-accent-600/15 [&_input[type=color]]:p-1 [&_input[type=text]]:font-sans [&_label]:flex [&_label]:min-w-0 [&_label]:flex-col [&_label]:gap-1 [&_label]:text-[11.5px] [&_label]:text-mute [&_select]:h-8 [&_select]:w-full [&_select]:rounded-lg [&_select]:border [&_select]:border-line [&_select]:bg-paper [&_select]:ps-2.5 [&_select]:pe-7 [&_select]:text-[12.5px] [&_select]:text-ink pointer-coarse:[&_input]:text-base';
export const actionsClass =
  'actions mt-3 flex flex-wrap items-center gap-1.5 [&_.btn]:border-line [&_.btn]:bg-paper [&_.btn:hover]:border-rule';
export const statsClass =
  'stats mb-2 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line [&>div:only-child]:col-span-2 [&>div]:bg-paper [&>div]:p-3 [&_small]:block [&_small]:font-mono [&_small]:text-[10.5px] [&_small]:tracking-wide [&_small]:text-faint [&_small]:uppercase';
export const statValueClass = 'big mt-1 block text-xl font-medium tracking-tight tabular-nums';
export const totalClass =
  'total mt-3 flex items-center justify-between border-t border-line pt-2.5 text-[13px] [&_b]:font-mono [&_b]:font-medium [&_b]:tabular-nums';
export const mutedClass = 'muted text-xs leading-relaxed text-mute';
export const collapse: Record<
  string,
  Partial<Record<'button' | 'label' | 'hide' | 'show', string>>
> = {
  subtitle: { hide: 'in-[[data-collapse~=subtitle]]:hidden!' },
  secondary: {
    hide: 'in-[[data-collapse~=secondary]]:hidden!',
    show: 'hidden! in-[[data-collapse~=secondary]]:inline-flex!',
  },
  agents: {
    button:
      'in-[[data-collapse~=agents]]:w-8! in-[[data-collapse~=agents]]:px-0! pointer-coarse:in-[[data-collapse~=agents]]:w-10!',
    label: 'in-[[data-collapse~=agents]]:sr-only',
  },
  file: {
    button:
      'in-[[data-collapse~=file]]:w-8! in-[[data-collapse~=file]]:px-0! pointer-coarse:in-[[data-collapse~=file]]:w-10!',
    label: 'in-[[data-collapse~=file]]:sr-only',
  },
  share: {
    button:
      'in-[[data-collapse~=share]]:w-8! in-[[data-collapse~=share]]:px-0! pointer-coarse:in-[[data-collapse~=share]]:w-10!',
    label: 'in-[[data-collapse~=share]]:sr-only',
  },
  view: {
    button:
      'in-[[data-collapse~=view]]:w-8! in-[[data-collapse~=view]]:px-0! pointer-coarse:in-[[data-collapse~=view]]:w-10!',
    label: 'in-[[data-collapse~=view]]:sr-only',
  },
  brand: { hide: 'in-[[data-collapse~=brand]]:hidden!' },
  redo: { hide: 'in-[[data-collapse~=redo]]:hidden!' },
  agentsMenu: { hide: 'in-[[data-collapse~=agentsMenu]]:hidden!' },
  logo: { hide: 'in-[[data-collapse~=logo]]:hidden!' },
};
