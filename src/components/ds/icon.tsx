import * as Iconsax from "iconsax-reactjs";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/**
 * Iconsax only (DS sheet 05). `name` is the icon name used in the FigCraft file (Icon/Linear/<name>),
 * which follows the Iconify set. It differs from the iconsax-reactjs export in a few places — mapped here,
 * verified against the file's components:
 *   arrow-left-1 / arrow-right-1 / arrow-up-1 / arrow-down  → chevrons (ArrowLeft2 / ArrowRight2 / ArrowUp2 / ArrowDown2)
 *   arrow-left / arrow-right                                 → straight arrows
 *   menu → HamburgerMenu · menu-1 (2×2 circle grid) → Menu · note-2 → Notepad2
 * Add icons to ICONS as screens need them.
 */

/**
 * close: a plain ✕ (Design System · Icon/Linear/close, added with sheet 12 · Toasts). Iconsax has no bare ✕, so it is
 * drawn in the Iconsax style: 24 grid, stroke 1.5, round caps.
 */
function Close({ size = 24, color = "currentColor", variant, ...rest }: Omit<ComponentProps<"svg">, "ref"> & { size?: number | string; color?: string; variant?: string }) {
  void variant
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" {...rest}>
      <path d="M7 7l10 10M17 7L7 17" stroke={color} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

type DrawnProps = Omit<ComponentProps<"svg">, "ref"> & { size?: number | string; color?: string; variant?: string }

/**
 * pill (v16.0 Pharmacy nav): Iconsax has no pill or capsule, so a capsule is drawn in the Iconsax Linear style (24 grid,
 * stroke 1.5, round caps). "Bold" fills the left half like Iconsax's bold variants.
 */
function Pill({ size = 24, color = "currentColor", variant, ...rest }: DrawnProps) {
  const bold = variant === "Bold"
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" {...rest}>
      {bold && <path d="M12.06 7.53 7.53 12.06l-1.6 1.6a3.2 3.2 0 0 0 4.52 4.53l1.61-1.61 4.52-4.52-4.52-4.53Z" fill={color} />}
      <path d="M10.4 19.1a4.53 4.53 0 0 1-6.4-6.4L12.7 4a4.53 4.53 0 0 1 6.4 6.4L10.4 19.1Z" stroke={color} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
      <path d="m8.35 8.35 7.3 7.3" stroke={color} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/**
 * ambulance (v16.0 Home care nav): Iconsax has no ambulance, so a van with a medical cross is drawn in the Iconsax Linear
 * style (24 grid, stroke 1.5, round caps). "Bold" fills the body.
 */
function Ambulance({ size = 24, color = "currentColor", variant, ...rest }: DrawnProps) {
  const bold = variant === "Bold"
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" {...rest}>
      {bold && <path d="M2.75 6.5a1.5 1.5 0 0 1 1.5-1.5h9.5v11.75H2.75V6.5Z" fill={color} fillOpacity={0.25} />}
      <path d="M13.75 16.75V5H4.25a1.5 1.5 0 0 0-1.5 1.5v8.75a1.5 1.5 0 0 0 1.5 1.5h1" stroke={color} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
      <path d="M13.75 8.25h3.6a1.5 1.5 0 0 1 1.3.75l2.2 3.8a1.5 1.5 0 0 1 .2.75v2.7a.5.5 0 0 1-.5.5h-1.3M13.75 16.75h-4.5M13.75 12.5h7.2" stroke={color} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
      <path d="M7.25 18.75a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM17.25 18.75a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z" stroke={color} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
      <path d="M8.25 7.75v4M6.25 9.75h4" stroke={color} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

const ICONS = {
  // Pharmacy and Home care (v16.0): drawn, Iconsax has neither
  pill: Pill,
  ambulance: Ambulance,
  // Toasts (Design System · 12 · Toasts)
  close: Close,
  // Eyes & Dental (Design System · "Added icons · Eyes & Dental")
  "3d-rotate": Iconsax.I3DRotate,
  "3dcube": Iconsax.I3Dcube,
  "presention-chart": Iconsax.PresentionChart,
  "rotate-left": Iconsax.RotateLeft,
  "search-zoom-in": Iconsax.SearchZoomIn,
  "search-zoom-out": Iconsax.SearchZoomOut,
  "maximize-4": Iconsax.Maximize4,
  "record-circle": Iconsax.RecordCircle,
  "send-2": Iconsax.Send2,
  layer: Iconsax.Layer,
  // Home visits (Appointments v13.0)
  house: Iconsax.Home,
  "house-2": Iconsax.House2,
  weight: Iconsax.Weight,
  gps: Iconsax.Gps,
  // Sales and Stock (design v11.0)
  box: Iconsax.Box,
  "box-add": Iconsax.BoxAdd,
  shop: Iconsax.Shop,
  truck: Iconsax.Truck,
  "clipboard-tick": Iconsax.ClipboardTick,
  // Help & support (v10.0)
  flash: Iconsax.Flash,
  "message-question": Iconsax.MessageQuestion,
  "video-play": Iconsax.VideoPlay,
  text: Iconsax.Text,
  "task-square": Iconsax.TaskSquare,
  "arrow-up-2": Iconsax.ArrowUp2,
  "arrow-down-2": Iconsax.ArrowDown2,
  "attach-circle": Iconsax.AttachCircle,
  // Sales (v11.0)
  repeat: Iconsax.Repeat,
  "ticket-discount": Iconsax.TicketDiscount,
  scan: Iconsax.Scan,
  "truck-fast": Iconsax.TruckFast,
  // Treasury (v12.0)
  "receipt-discount": Iconsax.ReceiptDiscount,
  "empty-wallet-time": Iconsax.EmptyWalletTime,
  bank: Iconsax.Bank,
  "receipt-text": Iconsax.ReceiptText,
  strongbox: Iconsax.Strongbox,
  "wallet-check": Iconsax.WalletCheck,
  "card-pos": Iconsax.CardPos,
  // Doctors (Design System · "Added icons · Doctors")
  teacher: Iconsax.Teacher,
  "user-remove": Iconsax.UserRemove,
  "user-tick": Iconsax.UserTick,
  // Clinics (Design System · "Added icons · Clinics")
  happyemoji: Iconsax.Happyemoji,
  "brush-2": Iconsax.Brush2,
  lovely: Iconsax.Lovely,
  sound: Iconsax.Sound,
  "pause-circle": Iconsax.PauseCircle,
  archive: Iconsax.Archive,
  copy: Iconsax.Copy,
  ruler: Iconsax.Ruler,
  activity: Iconsax.Activity,
  add: Iconsax.Add,
  "add-square": Iconsax.AddSquare,
  "arrow-down": Iconsax.ArrowDown2,
  "arrow-up-1": Iconsax.ArrowUp2,
  "arrow-left": Iconsax.ArrowLeft,
  "arrow-right": Iconsax.ArrowRight,
  "arrow-left-1": Iconsax.ArrowLeft2,
  "arrow-right-1": Iconsax.ArrowRight2,
  briefcase: Iconsax.Briefcase,
  "building-4": Iconsax.Building4,
  "buildings-2": Iconsax.Buildings2,
  "calendar-2": Iconsax.Calendar2,
  "calendar-add": Iconsax.CalendarAdd,
  "calendar-tick": Iconsax.CalendarTick,
  call: Iconsax.Call,
  "call-calling": Iconsax.CallCalling,
  "scan-barcode": Iconsax.ScanBarcode,
  category: Iconsax.Category,
  "chart-2": Iconsax.Chart2,
  "clipboard-text": Iconsax.ClipboardText,
  clock: Iconsax.Clock,
  "close-circle": Iconsax.CloseCircle,
  danger: Iconsax.Danger,
  "document-download": Iconsax.DocumentDownload,
  "document-text": Iconsax.DocumentText,
  "document-upload": Iconsax.DocumentUpload,
  drop: Iconsax.Drop,
  "edit-2": Iconsax.Edit2,
  "element-plus": Iconsax.ElementPlus,
  export: Iconsax.Export,
  eye: Iconsax.Eye,
  "eye-slash": Iconsax.EyeSlash,
  filter: Iconsax.Filter,
  play: Iconsax.Play,
  "finger-scan": Iconsax.FingerScan,
  gallery: Iconsax.Gallery,
  // The design's Iconsax "glass" is the lab flask; this package calls it ChemicalGlass (its Glass is spectacles).
  glass: Iconsax.ChemicalGlass,
  global: Iconsax.Global,
  health: Iconsax.Health,
  heart: Iconsax.Heart,
  "heart-search": Iconsax.HeartSearch,
  "setting-4": Iconsax.Setting4,
  "lamp-on": Iconsax.LampOn,
  "calendar-remove": Iconsax.CalendarRemove,
  "money-recive": Iconsax.MoneyRecive,
  share: Iconsax.Share,
  "folder-open": Iconsax.FolderOpen,
  "arrow-swap-horizontal": Iconsax.ArrowSwapHorizontal,
  "calendar-edit": Iconsax.CalendarEdit,
  "home-2": Iconsax.Home2,
  hospital: Iconsax.Hospital,
  import: Iconsax.Import,
  "info-circle": Iconsax.InfoCircle,
  "language-square": Iconsax.LanguageSquare,
  location: Iconsax.Location,
  lock: Iconsax.Lock,
  logout: Iconsax.Logout,
  menu: Iconsax.HamburgerMenu,
  "menu-1": Iconsax.Menu,
  message: Iconsax.Message,
  minus: Iconsax.Minus,
  "money-remove": Iconsax.MoneyRemove,
  moon: Iconsax.Moon,
  more: Iconsax.More,
  "note-2": Iconsax.Notepad2,
  "money-send": Iconsax.MoneySend,
  notification: Iconsax.Notification,
  people: Iconsax.People,
  personalcard: Iconsax.Personalcard,
  printer: Iconsax.Printer,
  "profile-2user": Iconsax.Profile2User,
  "profile-circle": Iconsax.ProfileCircle,
  "receipt-2": Iconsax.Receipt2,
  "receipt-minus": Iconsax.ReceiptMinus,
  refresh: Iconsax.Refresh,
  "search-normal-1": Iconsax.SearchNormal1,
  "setting-2": Iconsax.Setting2,
  "shield-tick": Iconsax.ShieldTick,
  "sidebar-left": Iconsax.SidebarLeft,
  "sidebar-right": Iconsax.SidebarRight,
  sms: Iconsax.Sms,
  sort: Iconsax.Sort,
  "star-1": Iconsax.Star1,
  "sun-1": Iconsax.Sun1,
  "tick-circle": Iconsax.TickCircle,
  "timer-1": Iconsax.Timer1,
  "tick-square": Iconsax.TickSquare,
  trash: Iconsax.Trash,
  "trend-down": Iconsax.TrendDown,
  "trend-up": Iconsax.TrendUp,
  user: Iconsax.User,
  "user-add": Iconsax.UserAdd,
  "user-search": Iconsax.UserSearch,
  video: Iconsax.Video,
  "wallet-money": Iconsax.WalletMoney,
  "warning-2": Iconsax.Warning2,
  // Messages (design v8.0)
  buildings: Iconsax.Buildings,
  calendar: Iconsax.Calendar,
  "direct-inbox": Iconsax.DirectInbox,
  flag: Iconsax.Flag,
  forward: Iconsax.Forward,
  google: Iconsax.Google,
  hashtag: Iconsax.Hashtag,
  "link-2": Iconsax.Link2,
  "message-add": Iconsax.MessageAdd,
  "message-text": Iconsax.MessageText,
  "messages-2": Iconsax.Messages2,
  "paperclip-2": Iconsax.Paperclip2,
  "pen-tool": Iconsax.PenTool,
  "security-user": Iconsax.SecurityUser,
  "user-tag": Iconsax.UserTag,
  "volume-slash": Iconsax.VolumeSlash,
  whatsapp: Iconsax.Whatsapp,
  card: Iconsax.Card,
  monitor: Iconsax.Monitor,
  "routing-2": Iconsax.Routing2,
  key: Iconsax.Key,
  mobile: Iconsax.Mobile,
} as const;

export type IconName = keyof typeof ICONS;
export const ICON_NAMES = Object.keys(ICONS) as IconName[];

/** Directional icons mirror in RTL (sheet 05 · "Directional · mirror in RTL"). */
const DIRECTIONAL = new Set<IconName>([
  "arrow-left",
  "arrow-right",
  "arrow-left-1",
  "arrow-right-1",
  "sidebar-left",
  "sidebar-right",
]);

type IconProps = Omit<ComponentProps<"svg">, "ref"> & {
  name: IconName;
  /** Linear by default; Bold only for active / selected states. */
  variant?: "linear" | "bold";
  /** 16 (badges, inputs, dense tables) · 20 (buttons, nav, cards) · 24 (headers, empty states) */
  size?: 16 | 20 | 24 | number;
  /** Set false to keep a directional icon un-mirrored. */
  mirror?: boolean;
  /** Accessible label; omit for decorative icons. */
  label?: string;
};

/** Size classes so parent rules like `[&_svg:not([class*='size-'])]:size-4` (buttons, menus) don't override the size. */
const SIZE_CLASS: Record<number, string> = { 16: "size-4", 18: "size-4.5", 20: "size-5", 22: "size-5.5", 24: "size-6", 26: "size-6.5" }

export function Icon({ name, variant = "linear", size = 20, mirror = true, label, className, ...rest }: IconProps) {
  const Cmp = ICONS[name]
  const sizeClass = SIZE_CLASS[size] ?? "";
  return (
    <Cmp
      variant={variant === "bold" ? "Bold" : "Linear"}
      size={size}
      color="currentColor"
      aria-hidden={label ? undefined : true}
      aria-label={label}
      role={label ? "img" : undefined}
      focusable={false}
      className={cn("shrink-0", sizeClass, mirror && DIRECTIONAL.has(name) && "rtl:-scale-x-100", className)}
      {...rest}
    />
  );
}
