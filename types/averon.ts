export type Role = 'owner' | 'manager' | 'cashier' | 'bartender' | 'staff';

export type PaymentMethod = 'Cash' | 'Orange Money' | 'Wave' | 'MTN Money';

export type PaymentStatus =
  | 'Completed'
  | 'Pending'
  | 'Failed'
  | 'Cancelled'
  | 'Refunded';

export type FulfillmentStatus =
  | 'Pending'
  | 'Accepted'
  | 'Preparing'
  | 'Ready'
  | 'Picked Up'
  | 'Cancelled';

export type EventStatus = 'Draft' | 'Active' | 'Closure Proposed' | 'Closed';

export interface InvitationRecord {
  id: string;
  organizationId: string;
  eventId?: string;
  email: string;
  role: Role;
  eventRole?: Role;
  status: 'Pending' | 'Accepted' | 'Revoked' | 'Expired';
  expiresAt: string;
  createdAt: string;
  invitedByName?: string;
}

export interface OrganizationRecord {
  id: string;
  name: string;
  /** Single source of truth for ownership (P1/ADR-001); membership role mirrors it. */
  ownerMemberId?: string;
  organizationType?: string;
  country?: string;
  contactEmail?: string;
  contactPhone?: string;
  timezone?: string;
  onboardingCompletedAt?: string;
}

export type StaffAssignmentCategory =
  | 'Floor Staff'
  | 'Setup Staff'
  | 'Cleaning Staff'
  | 'Runner'
  | 'Guest Assistance';

export type TaskCategory =
  | StaffAssignmentCategory
  | 'Setup'
  | 'Floor Operations'
  | 'Cleaning'
  | 'Logistics'
  | 'Equipment'
  | 'General Operations';

export type DutyStatus = 'On Duty' | 'Off Duty';

export type TaskPriority = 'Low' | 'Medium' | 'High' | 'Urgent';

export type TaskStatus = 'Pending' | 'In Progress' | 'Completed' | 'Cancelled';

export type TaskApprovalStatus =
  | 'Not Required'
  | 'Pending Review'
  | 'Approved'
  | 'Changes Requested';

export type AnnouncementType =
  | 'General'
  | 'Operational'
  | 'Urgent'
  | 'Schedule Change';

export type SpaceCategory =
  | 'Main Hall'
  | 'VIP Area'
  | 'Outdoor Area'
  | 'Entrance'
  | 'Reception'
  | 'Main Bar'
  | 'Secondary Bar'
  | 'Kitchen'
  | 'Storage Room'
  | 'Restrooms'
  | 'Backstage'
  | 'Emergency Exit'
  | 'Staff Area'
  | 'Custom';

export type SpaceAccessRestriction =
  | 'public'
  | 'vip'
  | 'staff_only'
  | 'restricted';

export type SpaceRouteType =
  | 'guest_route'
  | 'staff_corridor'
  | 'emergency_exit'
  | 'supply_route';

export interface EventSpace {
  id: string;
  eventId: string;
  name: string;
  description: string;
  category: SpaceCategory;
  customCategory?: string;
  location: string;
  imageUrl?: string;
  capacity?: number;
  accessRestriction: SpaceAccessRestriction;
  instructions: string;
  responsibleManagerId?: string;
  assignedStaffIds: string[];
  equipment: string[];
  isActive: boolean;
  /** Position on interactive floor plan image (percentage 0-100) */
  mapX?: number;
  mapY?: number;
  updatedAt: string;
}

export interface SpaceConnection {
  id: string;
  eventId: string;
  fromSpaceId: string;
  toSpaceId: string;
  routeType: SpaceRouteType;
  label?: string;
}

export interface ManagerDelegatedPermissions {
  canManageSpaceAssignments: boolean;
  canEditEventSpaces: boolean;
  canManageStaffCategories: boolean;
  canApproveTasks: boolean;
}

export interface EventScheduleItem {
  time: string;
  item: string;
  area?: string;
}

export interface EventZoneInfo {
  name: string;
  description: string;
}

export interface EventContactInfo {
  name: string;
  role: string;
  phone: string;
}

export interface EventRecord {
  id: string;
  organizationName?: string;
  name: string;
  venue: string;
  dateLabel: string;
  status: EventStatus;
  proposedBy?: string;
  closedBy?: string;
  targetRevenue: number;
  description?: string;
  locationAddress?: string;
  floorPlanImageUrl?: string;
  schedule?: EventScheduleItem[];
  zones?: EventZoneInfo[];
  contacts?: EventContactInfo[];
  guidelines?: string[];
}

export interface BarStation {
  id: string;
  eventId: string;
  name: string;
  zone: string;
  status: 'Active' | 'Paused' | 'High Load';
  capacityPerHour: number;
}

export type ProductCategory =
  | 'Cocktails'
  | 'Beers & Cider'
  | 'Soft & Water'
  | 'Spirits & Bottles'
  | 'Snacks';

export interface Product {
  id: string;
  name: string;
  category: ProductCategory;
  price: number; // FCFA
  barId: string;
  stock: number;
  lowStockThreshold: number;
  isOutOfStock: boolean;
  prepSecondsEstimate: number;
  imageUrl?: string;
}

export interface TeamMember {
  id: string;
  name: string;
  email: string;
  phone?: string;
  avatarUrl?: string;
  role: Role;
  organizationName?: string;
  accountStatus?: 'Active' | 'Suspended' | 'Invited';
  createdAt?: string;
  assignedEventId: string;
  assignedBarId?: string;
  staffCategories?: StaffAssignmentCategory[];
  dutyStatus?: DutyStatus;
  onboardingStatus?: 'pending' | 'in_progress' | 'completed' | 'not_required';
  status: 'Active' | 'On Break' | 'Offline';
  ordersHandled: number;
  avgSpeedSeconds: number;
  lastActiveAt: string;
}

export interface OrderItem {
  productId: string;
  name: string;
  qty: number;
  unitPrice: number;
}

export interface OrderTransaction {
  id: string;
  reference: string;
  ticketCode: string;
  eventId: string;
  barId: string;
  barName: string;
  items: OrderItem[];
  subtotal: number;
  discountAmount: number;
  discountReason?: string;
  total: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  fulfillmentStatus: FulfillmentStatus;
  cashierId: string;
  cashierName: string;
  bartenderId?: string;
  bartenderName?: string;
  createdAt: string;
  acceptedAt?: string;
  prepStartedAt?: string;
  readyAt?: string;
  pickedUpAt?: string;
  refundRequested?: boolean;
  refundRequestedBy?: string;
  refundReason?: string;
  refundAuthorizedBy?: string;
  refundAuthorizedAt?: string;
  omReference?: string;
  clientOpId?: string;
  sessionId?: string;
  offlineCreated?: boolean;
}

export interface CashMovement {
  id: string;
  type: 'in' | 'out';
  amount: number;
  reason: string;
  authorizedBy: string;
  createdAt: string;
}

export interface CashRegisterSession {
  id: string;
  cashierId: string;
  cashierName: string;
  eventId: string;
  status: 'open' | 'closed';
  openedAt: string;
  closedAt?: string;
  initialFloat: number;
  cashSales: number;
  inflows: number;
  outflows: number;
  theoreticalBalance: number;
  countedCash?: number;
  variance?: number;
  movements: CashMovement[];
  notes?: string;
}

export interface StockAdjustmentRequest {
  id: string;
  productId: string;
  productName: string;
  barId: string;
  barName: string;
  currentQty: number;
  proposedQty: number;
  reason: string;
  type: 'adjustment' | 'rupture' | 'anomaly';
  requiresOwner: boolean;
  status: 'Pending' | 'Approved' | 'Rejected';
  requestedBy: string;
  requestedRole: Role;
  reviewedBy?: string;
  createdAt: string;
}

export interface IncidentReport {
  id: string;
  eventId: string;
  barId?: string;
  title: string;
  severity: 'Low' | 'Medium' | 'High';
  status: 'Open' | 'Resolved';
  reportedBy: string;
  createdAt: string;
  notes: string;
}

export interface TaskReport {
  id: string;
  taskId: string;
  type: 'problem' | 'assistance';
  message: string;
  reportedById: string;
  reportedByName: string;
  createdAt: string;
}

export interface TaskComment {
  id: string;
  taskId: string;
  authorId: string;
  authorName: string;
  authorRole: Role;
  body: string;
  createdAt: string;
}

export interface StaffTask {
  id: string;
  eventId: string;
  title: string;
  description: string;
  category: TaskCategory;
  priority: TaskPriority;
  assignedById: string;
  assignedByName: string;
  assignedByRole: 'owner' | 'manager';
  assignedToIds: string[];
  assignedAt: string;
  startDate?: string;
  deadline: string;
  status: TaskStatus;
  instructions?: string;
  location?: string;
  spaceId?: string;
  attachmentUrl?: string;
  requiresApproval: boolean;
  approvalStatus: TaskApprovalStatus;
  reports: TaskReport[];
  comments?: TaskComment[];
  startedAt?: string;
  completedAt?: string;
}

export type IssueCategory =
  | 'Equipment'
  | 'Missing Supplies'
  | 'Venue / Space'
  | 'Guest Incident'
  | 'Operational Difficulty'
  | 'Assistance Request';

export type IssueStatus = 'Open' | 'In Progress' | 'Resolved' | 'Closed';

export interface IssueComment {
  id: string;
  issueId: string;
  authorId: string;
  authorName: string;
  authorRole: Role;
  body: string;
  createdAt: string;
}

export interface OperationalIssue {
  id: string;
  eventId: string;
  title: string;
  description: string;
  category: IssueCategory;
  priority: TaskPriority;
  status: IssueStatus;
  spaceId?: string;
  location?: string;
  linkedTaskId?: string;
  reportedById: string;
  reportedByName: string;
  reportedByRole: Role;
  assignedToId?: string;
  assignedToName?: string;
  comments: IssueComment[];
  createdAt: string;
  updatedAt: string;
}

export type ConversationType = 'direct' | 'group' | 'management';

export interface TeamConversation {
  id: string;
  eventId: string;
  type: ConversationType;
  title: string;
  participantIds: string[];
  createdById: string;
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  senderRole: Role;
  body: string;
  attachmentUrl?: string;
  attachmentName?: string;
  createdAt: string;
  readByIds: string[];
}

export interface EventAnnouncement {
  id: string;
  eventId: string;
  title: string;
  body: string;
  type: AnnouncementType;
  targetRoles?: Role[];
  publishedByName: string;
  publishedByRole: 'owner' | 'manager';
  createdAt: string;
  readByIds: string[];
}

export interface AuditLogEntry {
  id: string;
  action: string;
  actorId: string;
  actorName: string;
  actorRole: Role;
  entityType:
    | 'task'
    | 'announcement'
    | 'profile'
    | 'assignment'
    | 'security'
    | 'space'
    | 'issue'
    | 'message'
    | 'order'
    | 'payment'
    | 'cash'
    | 'stock'
    | 'event'
    | 'team'
    | 'product'
    | 'bar'
    | 'closure';
  entityId: string;
  summary: string;
  createdAt: string;
}

export interface StaffPreferences {
  language: 'en' | 'fr';
  themePreference: 'light' | 'dark' | 'system';
  notifyNewAssignments: boolean;
  notifyUrgentAnnouncements: boolean;
  notifyScheduleChanges: boolean;
}

export interface RolePreferences {
  language: 'en' | 'fr';
  themePreference: 'light' | 'dark' | 'system';
  emailNotifications: boolean;
  soundNotifications: boolean;
  inAppNotifications: boolean;
  // Staff / Operational
  notifyNewAssignments: boolean;
  notifyUrgentAnnouncements: boolean;
  notifyScheduleChanges: boolean;
  notifyMessages: boolean;
  // Manager
  notifyIssueReports: boolean;
  notifyTaskUpdates: boolean;
  // Cashier
  notifyPaymentAlerts: boolean;
  notifyCashSessionAlerts: boolean;
  // Bartender
  notifyNewOrders: boolean;
  notifyOrderStatus: boolean;
  notifyInventoryAlerts: boolean;
  // Owner
  defaultRequireTaskApproval: boolean;
  defaultEventTimezone: string;
  allowCrossEventVisibility: boolean;
}

export type NotificationCategory =
  | 'order'
  | 'payment'
  | 'stock'
  | 'cash'
  | 'system'
  | 'task'
  | 'announcement'
  | 'message'
  | 'venue'
  | 'issue';

export interface AppNotification {
  id: string;
  targetRoles: Role[];
  /** When provided, only these specific user IDs see this notification */
  targetMemberIds?: string[];
  title: string;
  message: string;
  category: NotificationCategory;
  severity: 'info' | 'success' | 'warning' | 'error';
  read: boolean;
  readByIds?: string[];
  createdAt: string;
  entityType?: 'task' | 'conversation' | 'announcement' | 'space' | 'issue' | 'order' | 'stock';
  entityId?: string;
  deepLinkTab?: string;
}

export interface DeepLinkTarget {
  tab: string;
  entityType?: AppNotification['entityType'];
  entityId?: string;
  nonce: number;
}

export interface SyncOperation {
  id: string;
  action: string;
  entity: string;
  summary: string;
  createdAt: string;
  status: 'queued' | 'synced' | 'failed';
}

export interface HourlyMetricPoint {
  label: string;
  sales: number;
  orders: number;
  returnsOrFailed: number;
}

export interface AveronState {
  activeRole: Role;
  activeOrganizationId: string;
  organizations: OrganizationRecord[];
  activeMemberId?: string;
  activeEventId: string;
  events: EventRecord[];
  bars: BarStation[];
  products: Product[];
  team: TeamMember[];
  orders: OrderTransaction[];
  cashSessions: CashRegisterSession[];
  stockAdjustments: StockAdjustmentRequest[];
  incidents: IncidentReport[];
  staffTasks: StaffTask[];
  eventSpaces: EventSpace[];
  spaceConnections: SpaceConnection[];
  operationalIssues: OperationalIssue[];
  conversations: TeamConversation[];
  messages: ChatMessage[];
  announcements: EventAnnouncement[];
  auditLogs: AuditLogEntry[];
  invitations: InvitationRecord[];
  staffPreferences: StaffPreferences;
  rolePreferences: Record<Role, RolePreferences>;
  managerDelegation: ManagerDelegatedPermissions;
  notifications: AppNotification[];
  syncQueue: SyncOperation[];
  lastSyncedAt: string;
  hourlySeries: HourlyMetricPoint[];
  nextTicketNumber: number;
}
