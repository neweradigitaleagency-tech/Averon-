import { Role } from '@/types/averon';

export interface OnboardingOption {
  id: string;
  label: string;
  description: string;
}

export interface OnboardingIntegration {
  id: string;
  name: string;
  description: string;
  category: string;
}

export interface RoleOnboardingProfile {
  role: Role;
  roleLabel: string;
  shortLabel: string;
  headline: string;
  tagline: string;
  defaultEmailHint: string;
  firstDestinationTab: string;
  firstActionLabel: string;
  usageQuestion: string;
  usageOptions: OnboardingOption[];
  goalsQuestion: string;
  goalsOptions: OnboardingOption[];
  contextQuestion: string;
  contextOptions: OnboardingOption[];
  integrationsSubtitle: string;
  integrations: OnboardingIntegration[];
  inviteTitle: string;
  inviteSubtitle: string;
  canInviteTeammates: boolean;
  defaultInviteRole: Role;
  permissionsCan: string[];
  permissionsCannot: string[];
}

export const ATTRIBUTION_OPTIONS: OnboardingOption[] = [
  { id: 'word_of_mouth', label: 'Word of mouth', description: 'Recommended by a colleague or friend' },
  { id: 'promoter_network', label: 'Event network', description: 'From a venue, festival, or agency partner' },
  { id: 'social_media', label: 'Social media', description: 'Instagram, LinkedIn, X, or TikTok' },
  { id: 'search', label: 'Search engine', description: 'Google or online comparison' },
  { id: 'expo', label: 'Conference or demo', description: 'Seen live at an industry event' },
  { id: 'other', label: 'Other', description: 'Another channel or direct link' },
];

export const ROLE_ONBOARDING_CONFIG: Record<Role, RoleOnboardingProfile> = {
  owner: {
    role: 'owner',
    roleLabel: 'Party Owner',
    shortLabel: 'Owner',
    headline: 'Set up your event organization',
    tagline: 'Configure venues, delegate teams, and monitor live revenue across every bar and zone.',
    defaultEmailHint: 'moussa.kane@averon.app',
    firstDestinationTab: 'dashboard',
    firstActionLabel: 'Enter Owner Dashboard',
    usageQuestion: 'How do you plan to use Averon?',
    usageOptions: [
      { id: 'nightlife', label: 'Nightlife & festivals', description: 'High-volume concerts, clubs, and multi-bar nights' },
      { id: 'corporate', label: 'Galas & private events', description: 'Brand activations, weddings, and VIP hospitality' },
      { id: 'venues', label: 'Multi-venue operations', description: 'Permanent lounges, rooftops, and recurring series' },
      { id: 'popups', label: 'Pop-up bars & collectives', description: 'Mobile crews and seasonal event productions' },
    ],
    goalsQuestion: 'What do you want to set up first?',
    goalsOptions: [
      { id: 'revenue', label: 'Track live revenue & margins', description: 'Monitor sales velocity and payment mix' },
      { id: 'spaces', label: 'Map event spaces & routes', description: 'Place zones, access rules, and floor plans' },
      { id: 'delegation', label: 'Delegate team permissions', description: 'Define what Event Managers can control' },
      { id: 'audits', label: 'Audit cash & stock variances', description: 'Approve high-value stock adjustments' },
      { id: 'comms', label: 'Centralize team communication', description: 'Run broadcasts and leadership threads' },
    ],
    contextQuestion: 'What is your typical event size?',
    contextOptions: [
      { id: 'xs', label: 'Under 200 guests', description: 'Intimate gatherings and private lounges' },
      { id: 'sm', label: '200 – 1,000 guests', description: 'Mid-size club nights and showcases' },
      { id: 'md', label: '1,000 – 5,000 guests', description: 'Large venues and weekend series' },
      { id: 'lg', label: '5,000+ guests', description: 'Festivals and multi-stage productions' },
    ],
    integrationsSubtitle: 'Bring schedule and payout context into your organization. You can connect these anytime later.',
    integrations: [
      { id: 'google_calendar', name: 'Google Calendar', description: 'Sync event dates, load-in calls, and run-of-show slots', category: 'Schedule' },
      { id: 'gmail', name: 'Gmail / Workspace', description: 'Send staff briefings and automated end-of-night CSV summaries', category: 'Email' },
      { id: 'orange_money', name: 'Orange Money Alerts', description: 'Mirror mobile payment confirmations in your sales ledger', category: 'Payments' },
      { id: 'whatsapp_bridge', name: 'WhatsApp Ops Bridge', description: 'Share urgent floor announcements with leads on duty', category: 'Comms' },
    ],
    inviteTitle: 'Invite your leadership & event team',
    inviteSubtitle: 'Add Event Managers, Cashiers, Bartenders, or Staff now — or continue and invite them later.',
    canInviteTeammates: true,
    defaultInviteRole: 'manager',
    permissionsCan: [
      'Full control over events, spaces, floor plans, and final event closure',
      'Create, delegate, and audit all team roles and Manager permissions',
      'Approve high-value stock adjustments, refunds, and financial reports',
      'Access all direct, group, and management-only communication channels',
    ],
    permissionsCannot: [],
  },

  manager: {
    role: 'manager',
    roleLabel: 'Event Manager',
    shortLabel: 'Manager',
    headline: 'Configure your operations desk',
    tagline: 'Coordinate staff on duty, assign tasks, resolve floor issues, and keep every station moving.',
    defaultEmailHint: 'fatou.ndiaye@averon.app',
    firstDestinationTab: 'dashboard',
    firstActionLabel: 'Enter Manager Workspace',
    usageQuestion: 'How will you coordinate events with Averon?',
    usageOptions: [
      { id: 'single_venue', label: 'Single venue shift lead', description: 'Manage daily operations for one location' },
      { id: 'multi_zone', label: 'Multi-zone coordinator', description: 'Oversee floor staff across indoor and outdoor zones' },
      { id: 'bar_floor', label: 'Bar & floor supervisor', description: 'Balance cashier throughput, bar queues, and stock' },
      { id: 'incident_lead', label: 'Operations & incident lead', description: 'Focus on safety, escalations, and closure checks' },
    ],
    goalsQuestion: 'What do you want to streamline first?',
    goalsOptions: [
      { id: 'tasks', label: 'Assign & review staff tasks', description: 'Track pending, active, and approval-pending work' },
      { id: 'issues', label: 'Resolve reported issues', description: 'Triage equipment, supply, and guest reports' },
      { id: 'stock', label: 'Approve bar stock requests', description: 'Validate routine bartender adjustments fast' },
      { id: 'refunds', label: 'Handle live refund requests', description: 'Authorize cashier refunds without delays' },
      { id: 'comms', label: 'Coordinate shifts in real time', description: 'Message staff directly or post announcements' },
    ],
    contextQuestion: 'How many staff do you typically oversee per shift?',
    contextOptions: [
      { id: 't1', label: '1 – 5 team members', description: 'Lean crew with direct oversight' },
      { id: 't2', label: '6 – 15 team members', description: 'Standard bar and floor operation' },
      { id: 't3', label: '16 – 40 team members', description: 'Multi-bar or large venue production' },
      { id: 't4', label: '40+ team members', description: 'Festival-scale multi-zone coordination' },
    ],
    integrationsSubtitle: 'Link tools that help you coordinate schedules and field escalations faster.',
    integrations: [
      { id: 'google_calendar', name: 'Google Calendar', description: 'Import shift rosters and briefing checkpoints', category: 'Schedule' },
      { id: 'gmail', name: 'Gmail / Workspace', description: 'Receive escalated incident summaries and shift wrap-ups', category: 'Email' },
      { id: 'slack_ops', name: 'Slack / Ops Chat', description: 'Forward critical alerts to your production lead channel', category: 'Comms' },
      { id: 'sheet_export', name: 'Google Sheets Export', description: 'Sync task completion logs for post-event debriefs', category: 'Reports' },
    ],
    inviteTitle: 'Add floor staff or station leads',
    inviteSubtitle: 'Invite teammates directly to this event roster, or leave blank and continue immediately.',
    canInviteTeammates: true,
    defaultInviteRole: 'staff',
    permissionsCan: [
      'Create, assign, edit, and review operational tasks across Staff',
      'Monitor staff duty status, workloads, and open operational issues',
      'Validate routine stock adjustments, refunds, and propose event closure',
      'Communicate via direct, group, and management-only channels',
    ],
    permissionsCannot: [
      'Confirm final event closure (reserved for Party Owner)',
      'Modify Owner-level Manager delegation rules or delete protected records',
    ],
  },

  cashier: {
    role: 'cashier',
    roleLabel: 'Cashier',
    shortLabel: 'Cashier',
    headline: 'Ready your point-of-sale station',
    tagline: 'Ring up orders visually, send instant numbered tickets to the bar, and reconcile cash cleanly.',
    defaultEmailHint: 'aminata.diop@averon.app',
    firstDestinationTab: 'pos',
    firstActionLabel: 'Open Point of Sale',
    usageQuestion: 'Which terminal will you operate most often?',
    usageOptions: [
      { id: 'main_pos', label: 'Main floor POS', description: 'High-speed visual menu for walk-up guests' },
      { id: 'vip_desk', label: 'VIP & bottle service', description: 'Larger tabs, table notes, and mixed payments' },
      { id: 'roaming', label: 'Mobile / tablet checkout', description: 'Roaming queue-busting across busy zones' },
      { id: 'entry_booth', label: 'Entry & token booth', description: 'Prepaid vouchers, wristbands, and bundles' },
    ],
    goalsQuestion: 'What matters most during your shift?',
    goalsOptions: [
      { id: 'fast_pos', label: 'Faster visual checkout', description: 'Photo-first grid with one-tap cart controls' },
      { id: 'tickets', label: 'Instant numbered bar tickets', description: 'Open Ticket 1, 2, 3 automatically on payment' },
      { id: 'cash_drawer', label: 'Accurate cash float tracking', description: 'Log cash-in/out and end-of-shift counts' },
      { id: 'catalog', label: 'Manage menu & pricing', description: 'Add or update items right from your Catalog' },
    ],
    contextQuestion: 'What is your primary payment mix?',
    contextOptions: [
      { id: 'mixed_om', label: 'Cash & Orange Money', description: 'Balanced drawer and mobile money flow' },
      { id: 'cash_heavy', label: 'Mostly cash', description: 'Frequent change and mid-shift cash drops' },
      { id: 'card_vip', label: 'Mostly card & VIP tabs', description: 'Digital receipts and fewer cash movements' },
      { id: 'all', label: 'All payment methods', description: 'Full mix across every event' },
    ],
    integrationsSubtitle: 'Optional hardware and receipt shortcuts for your register. You can skip and start selling right away.',
    integrations: [
      { id: 'thermal_printer', name: 'Bluetooth Receipt Printer', description: 'Auto-print numbered bar pickup tickets on confirmation', category: 'Hardware' },
      { id: 'om_webhook', name: 'Orange Money Confirmation', description: 'Instant chime when mobile payments clear', category: 'Payments' },
      { id: 'drawer_kick', name: 'Cash Drawer Sync', description: 'Pair shift opening/closing balances with drawer count', category: 'Register' },
      { id: 'sheets_tally', name: 'Daily Sheet Tally', description: 'Export transaction history at shift close', category: 'Reports' },
    ],
    inviteTitle: 'Connect with your bar & shift lead',
    inviteSubtitle: 'Your orders route straight to the paired bar queue. Optionally note a backup teammate email or skip.',
    canInviteTeammates: false,
    defaultInviteRole: 'cashier',
    permissionsCan: [
      'Create orders, apply permitted discounts, and send paid tickets to the bar',
      'Add and update sellable items in the Cashier Catalog',
      'Open, track, and close your personal cash register session',
      'Request refunds for Manager/Owner approval and manage your profile',
    ],
    permissionsCannot: [
      'Authorize refunds independently or alter final event closure',
      'Access management-only chats, task administration, or venue configuration',
    ],
  },

  bartender: {
    role: 'bartender',
    roleLabel: 'Bartender',
    shortLabel: 'Bartender',
    headline: 'Set up your bar preparation queue',
    tagline: 'Track paid drink tickets in real time, pace prep speed, and flag low inventory before rupture.',
    defaultEmailHint: 'ibrahima.sarr@averon.app',
    firstDestinationTab: 'queue',
    firstActionLabel: 'Open Bar Queue',
    usageQuestion: 'What type of bar station are you running?',
    usageOptions: [
      { id: 'high_vol', label: 'High-volume main bar', description: 'Fast turnaround for beer, softs, and classics' },
      { id: 'craft_vip', label: 'Craft & VIP lounge bar', description: 'Signature cocktails and bottle presentations' },
      { id: 'terrace', label: 'Outdoor terrace bar', description: 'Satellite station with runner restock needs' },
      { id: 'support', label: 'Back-of-house prep', description: 'Batching, ice, garnish, and stock fulfillment' },
    ],
    goalsQuestion: 'What helps you work fastest behind the bar?',
    goalsOptions: [
      { id: 'queue', label: 'Clear live ticket queue', description: 'Accept, prepare, mark ready, and confirm pickup' },
      { id: 'rupture', label: 'One-tap out-of-stock flags', description: 'Immediately pause sold-out items on POS' },
      { id: 'stock_req', label: 'Propose stock adjustments', description: 'Log breakage, spills, or replenishment fast' },
      { id: 'history', label: 'Review prepared history', description: 'Track average prep speed and completed tickets' },
    ],
    contextQuestion: 'What is your target ticket preparation speed?',
    contextOptions: [
      { id: 'fast', label: 'Under 45 seconds', description: 'Express pours and high-velocity nights' },
      { id: 'balanced', label: '45 – 90 seconds', description: 'Mixed drinks, shots, and quick cocktails' },
      { id: 'craft', label: '90+ seconds', description: 'Bespoke cocktails and bottle service' },
      { id: 'flex', label: 'Adaptive by peak hour', description: 'Switches speed target as crowd builds' },
    ],
    integrationsSubtitle: 'Optional station helpers to keep your hands free during rush hour.',
    integrations: [
      { id: 'bar_chime', name: 'New Ticket Audio Chime', description: 'Play a soft alert when paid orders enter your queue', category: 'Alerts' },
      { id: 'kds_sync', name: 'Bar Display Sync', description: 'Mirror queue columns onto a mounted station tablet', category: 'Display' },
      { id: 'stock_alerts', name: 'Low Stock Ping', description: 'Notify runners automatically below par threshold', category: 'Inventory' },
      { id: 'google_calendar', name: 'Shift Calendar', description: 'Keep call times and bar close schedules handy', category: 'Schedule' },
    ],
    inviteTitle: 'Stay synced with your cashiers & runners',
    inviteSubtitle: 'Your station receives tickets automatically once cashiers confirm payment. Continue anytime.',
    canInviteTeammates: false,
    defaultInviteRole: 'bartender',
    permissionsCan: [
      'Accept, prepare, mark ready, and complete paid bar tickets in real time',
      'Toggle out-of-stock flags immediately synced with Cashier POS',
      'Submit stock adjustment proposals for Manager/Owner validation',
      'Inspect prepared history, receive notifications, and edit your profile',
    ],
    permissionsCannot: [
      'Collect payments, issue refunds, or modify catalog prices',
      'Access management-only channels or staff task administration',
    ],
  },

  staff: {
    role: 'staff',
    roleLabel: 'Operational Staff',
    shortLabel: 'Staff',
    headline: 'Welcome to your event floor guide',
    tagline: 'See your assigned duties, check the venue layout, read announcements, and report issues fast.',
    defaultEmailHint: 'cheikh.fall@averon.app',
    firstDestinationTab: 'dashboard',
    firstActionLabel: 'Enter Staff Dashboard',
    usageQuestion: 'What is your primary role on the floor?',
    usageOptions: [
      { id: 'floor', label: 'Floor staff', description: 'Keep service zones organized and assist active stations' },
      { id: 'setup', label: 'Setup & staging', description: 'Build zones, signage, barriers, and seating' },
      { id: 'guests', label: 'Guest assistance', description: 'Welcome arrivals, direct queues, and answer questions' },
      { id: 'runner', label: 'Runner & logistics', description: 'Restock supplies, ice, and equipment between areas' },
    ],
    goalsQuestion: 'What will you check most during your shift?',
    goalsOptions: [
      { id: 'my_tasks', label: 'My assigned tasks', description: 'Start tasks and mark them completed on the go' },
      { id: 'map', label: 'Interactive venue map', description: 'See your assigned area and nearby corridors' },
      { id: 'announcements', label: 'Urgent announcements', description: 'Stay informed of schedule or zone changes' },
      { id: 'report', label: 'Report problems fast', description: 'Flag equipment issues or request backup in seconds' },
      { id: 'messages', label: 'Team messages', description: 'Coordinate directly with your Event Manager' },
    ],
    contextQuestion: 'When are you typically on duty?',
    contextOptions: [
      { id: 'prep', label: 'Setup & pre-doors', description: 'Venue prep and pre-opening checks' },
      { id: 'peak', label: 'Peak event hours', description: 'Active guest flow and live floor support' },
      { id: 'closing', label: 'Closing & turnaround', description: 'Breakdown, cleanup, and lost & found' },
      { id: 'full', label: 'Full event shift', description: 'From call time through final sign-off' },
    ],
    integrationsSubtitle: 'Optional mobile helpers to stay reachable even when venue connectivity drops.',
    integrations: [
      { id: 'google_calendar', name: 'Google Calendar', description: 'Add your shift call time and schedule slots', category: 'Schedule' },
      { id: 'offline_map', name: 'Offline Venue Pack', description: 'Cache the floor plan and emergency contacts locally', category: 'Offline' },
      { id: 'push_alerts', name: 'Priority Task Alerts', description: 'Highlight Urgent tasks and schedule changes', category: 'Alerts' },
      { id: 'duty_ping', name: 'On-Duty Check-In', description: 'Remind you to switch duty status at shift start', category: 'Shift' },
    ],
    inviteTitle: 'Connected to your event crew',
    inviteSubtitle: 'Your tasks and announcements appear automatically from your Event Manager or Owner.',
    canInviteTeammates: false,
    defaultInviteRole: 'staff',
    permissionsCan: [
      'View and execute tasks assigned directly to you',
      'Add task comments, report problems, and request assistance',
      'View read-only Event Information, Venue Map, and Announcements',
      'Message teammates in your conversations and edit your personal profile',
    ],
    permissionsCannot: [
      'Create, assign, edit, or delete operational tasks',
      'Publish announcements or modify event/venue configuration',
    ],
  },
};

export const ALL_ROLES: Role[] = ['owner', 'manager', 'cashier', 'bartender', 'staff'];

export function deriveNameFromEmail(email: string): string {
  const local = email.split('@')[0]?.trim() || '';
  if (!local) return '';
  return local
    .replace(/[._-]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(' ');
}

export interface CompletedOnboardingRecord {
  completedAt: string;
  email: string;
  usage: string | null;
  goals: string[];
  context: string | null;
  attribution: string | null;
  integrations: string[];
  selectedPlan?: 'free' | 'business_trial';
}

const STORAGE_KEY = 'averon_onboarding_v1';

export function loadOnboardingMap(): Partial<Record<Role, CompletedOnboardingRecord>> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Partial<Record<Role, CompletedOnboardingRecord>>;
  } catch {
    return {};
  }
}

export function saveOnboardingRecord(role: Role, record: CompletedOnboardingRecord) {
  if (typeof window === 'undefined') return;
  try {
    const current = loadOnboardingMap();
    current[role] = record;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
  } catch {
    // Ignore storage errors in restricted browsing modes
  }
}
