// Production UI primitives of the Naya redesign (NAYA_REDESIGN_RULES.md §3.7). Behaviour from Radix
// (@radix-ui/react-{select,popover,dialog,tooltip,tabs}), icons from lucide-react, looks from the
// --ny-* tokens in src/styles/ny-primitives.css. No Tailwind: the legacy CSS stays untouched.

export { Accordion } from './accordion.tsx'
export { Avatar } from './avatar.tsx'
export { avatarTone, TEAM_TONE, type AvatarTone } from './avatar-tone.ts'
export { Badge, type BadgeTone } from './badge.tsx'
export { BrandMark } from './brand.tsx'
export { Button, IconButton } from './button.tsx'
export { ConfirmDialog } from './confirm-dialog.tsx'
export { CopyButton } from './copy-button.tsx'
export { Dialog } from './dialog.tsx'
export { CARD_ICON, CONFIRM_ICON, CONTROL_ICON, ICON_STROKE } from './icon.ts'
export { Input } from './input.tsx'
export { PageToolbar, type PageSearch, type PageSync } from './page-toolbar.tsx'
export { Popover, PopoverClose, PopoverContent, PopoverTrigger } from './popover.tsx'
export { Select, type SelectOption } from './select.tsx'
export { SAVING_LABEL, SelectField } from './select-field.tsx'
export { Skeleton } from './skeleton.tsx'
export { Spinner } from './spinner.tsx'
export { Tabs, TabsContent, TabsList, TabsTrigger } from './tabs.tsx'
export { Tooltip } from './tooltip.tsx'
