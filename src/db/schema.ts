import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn, bigint, boolean, char, check, customType, date, index, inet, integer, jsonb, numeric, pgEnum, pgSequence,
  pgTable, pgView, primaryKey, smallint, text, timestamp, unique, uniqueIndex, uuid, varchar,
} from 'drizzle-orm/pg-core';
import { PERMISSIONS } from '../lib/permissions';

export const userRole = pgEnum('user_role', ['super_admin', 'admin', 'user']);
export const permissionKey = pgEnum('permission_key', PERMISSIONS);
export const reasonKind = pgEnum('reason_kind', ['undo', 'refinish', 'hold', 'cancel']);
export const department = pgEnum('department', ['machine', 'stitch', 'value_add']);
export const labelColor = pgEnum('label_color', ['blue', 'green', 'yellow', 'orange', 'red', 'purple', 'pink', 'grey']);
export const challanStatus = pgEnum('challan_status', ['active', 'on_hold', 'cancelled']);
export const movementKind = pgEnum('movement_kind', ['forward', 'undo', 'loss']);
export const lossType = pgEnum('loss_type', ['short', 'damaged', 'rejected']);
export const refinishStatus = pgEnum('refinish_status', ['completed', 'delivered']);

// Document numbers. A sequence never hands out the same number twice.
export const designNoSeq = pgSequence('design_no_seq');
export const challanNoSeq = pgSequence('challan_no_seq');
export const refinishNoSeq = pgSequence('refinish_no_seq');
export const fromRefinishNoSeq = pgSequence('from_refinish_no_seq');
export const jobOrderNoSeq = pgSequence('job_order_no_seq');

// ---- shared column builders ----
const id = () => uuid('id').primaryKey().defaultRandom();
const ts = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => ts('created_at').notNull().defaultNow();
const updatedAt = () => ts('updated_at').notNull().defaultNow().$onUpdate(() => new Date());
const isActive = () => boolean('is_active').notNull().default(true);
const userRef = (name: string) => uuid(name).references((): AnyPgColumn => users.id);
/** Nothing is ever removed: a filled deleted_at means "deleted". */
const softDelete = () => ({ deletedAt: ts('deleted_at'), deletedBy: userRef('deleted_by') });
const requestId = () => uuid('request_id').notNull();
const MOBILE = sql.raw(`'^[6-9][0-9]{9}$'`);
const GSTIN = sql.raw(`'^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'`);
const live = sql`deleted_at IS NULL`;

// ---- access ----
export const users = pgTable('users', {
  id: id(),
  name: varchar('name', { length: 100 }).notNull(),
  email: varchar('email', { length: 150 }),
  mobile: varchar('mobile', { length: 15 }),
  password: varchar('password', { length: 72 }).notNull(),
  passwordReadable: text('password_readable'),
  role: userRole('role').notNull().default('user'),
  /** The first admin. Other admins cannot edit or delete this account. */
  isBaseAdmin: boolean('is_base_admin').notNull().default(false),
  promptPasswordChange: boolean('prompt_password_change').notNull().default(true),
  isActive: isActive(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  ...softDelete(),
}, (t) => [
  uniqueIndex('users_email_key').on(sql`lower(${t.email})`).where(live),
  uniqueIndex('users_mobile_key').on(t.mobile).where(live),
  uniqueIndex('users_one_super_admin').on(t.role).where(sql`role = 'super_admin'`),
  uniqueIndex('users_one_base_admin').on(t.isBaseAdmin).where(sql`is_base_admin`),
  check('users_login_check', sql`${t.email} IS NOT NULL OR ${t.mobile} IS NOT NULL`),
  check('users_mobile_check', sql`${t.mobile} ~ '^[+]?[0-9]{10,14}$'`),
  check('users_base_admin_check', sql`NOT ${t.isBaseAdmin} OR (${t.role} = 'admin' AND ${t.deletedAt} IS NULL AND ${t.isActive})`),
]);

export const sessions = pgTable('sessions', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id),
  tokenHash: char('token_hash', { length: 64 }).notNull().unique(),
  expiresAt: ts('expires_at').notNull(),
  revokedAt: ts('revoked_at'),
  createdAt: createdAt(),
}, (t) => [index('sessions_user_idx').on(t.userId).where(sql`revoked_at IS NULL`)]);

/** Outlet ids of the old app (and typed ones). The current one is the first folder of new uploads. */
export const oldOutlets = pgTable('old_outlets', {
  outletId: text('outlet_id').primaryKey(),
  name: text('name').notNull(),
  isCurrent: boolean('is_current').notNull().default(false),
  importedAt: ts('imported_at'),
  updatedAt: updatedAt(),
}, (t) => [
  uniqueIndex('old_outlets_one_current').on(t.isCurrent).where(sql`is_current`),
  check('old_outlets_id_check', sql`${t.outletId} ~ '^[A-Za-z0-9_-]{1,64}$'`),
]);

export const loginAttempts = pgTable('login_attempts', {
  key: varchar('key', { length: 200 }).primaryKey(),
  failedCount: smallint('failed_count').notNull().default(0),
  windowStartedAt: ts('window_started_at').notNull().defaultNow(),
  lockedUntil: ts('locked_until'),
}, (t) => [check('login_attempts_count_check', sql`${t.failedCount} >= 0`)]);

export const userPermissions = pgTable('user_permissions', {
  userId: uuid('user_id').notNull().references(() => users.id),
  permission: permissionKey('permission').notNull(),
  ...softDelete(),
}, (t) => [primaryKey({ columns: [t.userId, t.permission] })]);

const bytea = customType<{ data: Buffer }>({ dataType: () => 'bytea' });

/** One row: the uploaded sign-in picture. Empty data means the built-in one. */
export const loginImage = pgTable('login_image', {
  id: smallint('id').primaryKey().default(1),
  data: bytea('data'),
  mime: varchar('mime', { length: 30 }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [check('login_image_id_check', sql`${t.id} = 1`)]);

/** One row: the business details printed on documents and the alert limits. */
export const settings = pgTable('settings', {
  id: smallint('id').primaryKey().default(1),
  companyName: varchar('company_name', { length: 150 }).notNull(),
  gstin: varchar('gstin', { length: 15 }),
  address: text('address'),
  phone: varchar('phone', { length: 10 }),
  logoKey: text('logo_key'),
  numberPrefix: varchar('number_prefix', { length: 8 }).notNull().default('OJC'),
  overdueDays: smallint('overdue_days').notNull().default(30),
  valueAddAlertDays: smallint('value_add_alert_days').notNull().default(5),
  jobWorkDueDays: smallint('job_work_due_days').notNull().default(7),
  updatedAt: updatedAt(),
}, (t) => [
  check('settings_single_row_check', sql`${t.id} = 1`),
  check('settings_overdue_check', sql`${t.overdueDays} BETWEEN 1 AND 365`),
  check('settings_value_add_check', sql`${t.valueAddAlertDays} BETWEEN 1 AND 365`),
  check('settings_job_due_check', sql`${t.jobWorkDueDays} BETWEEN 1 AND 365`),
  check('settings_prefix_check', sql`${t.numberPrefix} ~ '^[A-Z0-9]{2,8}$'`),
  check('settings_gstin_check', sql`${t.gstin} IS NULL OR ${t.gstin} ~ ${GSTIN}`),
]);

export const reasons = pgTable('reasons', {
  id: id(),
  kind: reasonKind('kind').notNull(),
  label: varchar('label', { length: 80 }).notNull(),
  isActive: isActive(),
  createdAt: createdAt(),
  ...softDelete(),
}, (t) => [uniqueIndex('reasons_label_key').on(t.kind, sql`lower(${t.label})`).where(live)]);

// ---- masters ----
export const clients = pgTable('clients', {
  id: id(),
  name: varchar('name', { length: 150 }).notNull(),
  mobile: varchar('mobile', { length: 10 }).notNull(),
  address: text('address'),
  gstin: varchar('gstin', { length: 15 }),
  isActive: isActive(),
  createdBy: userRef('created_by').notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  ...softDelete(),
}, (t) => [
  uniqueIndex('clients_name_key').on(sql`lower(${t.name})`).where(live),
  uniqueIndex('clients_mobile_key').on(t.mobile).where(live),
  check('clients_mobile_check', sql`${t.mobile} ~ ${MOBILE}`),
  check('clients_gstin_check', sql`${t.gstin} IS NULL OR ${t.gstin} ~ ${GSTIN}`),
]);

export const designs = pgTable('designs', {
  id: id(),
  designNo: varchar('design_no', { length: 40 }).notNull(),
  isCustom: boolean('is_custom').notNull().default(false),
  photoKey: text('photo_key'),
  thumbKey: text('thumb_key'),
  isActive: isActive(),
  createdBy: userRef('created_by').notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  ...softDelete(),
}, (t) => [
  uniqueIndex('designs_no_key').on(sql`lower(${t.designNo})`).where(live),
]);

export const fabrics = pgTable('fabrics', {
  id: id(),
  name: varchar('name', { length: 80 }).notNull(),
  isActive: isActive(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  ...softDelete(),
}, (t) => [uniqueIndex('fabrics_name_key').on(sql`lower(${t.name})`).where(live)]);

export const jobWorkers = pgTable('job_workers', {
  id: id(),
  name: varchar('name', { length: 100 }).notNull(),
  firmName: varchar('firm_name', { length: 150 }).notNull(),
  mobile: varchar('mobile', { length: 10 }).notNull(),
  departments: department('departments').array().notNull(),
  isActive: isActive(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  ...softDelete(),
}, (t) => [
  uniqueIndex('job_workers_mobile_key').on(t.mobile).where(live),
  check('job_workers_mobile_check', sql`${t.mobile} ~ ${MOBILE}`),
  check('job_workers_departments_check', sql`cardinality(${t.departments}) >= 1`),
]);

export const labels = pgTable('labels', {
  id: id(),
  name: varchar('name', { length: 40 }).notNull(),
  color: labelColor('color').notNull().default('blue'),
  createdAt: createdAt(),
  ...softDelete(),
}, (t) => [uniqueIndex('labels_name_key').on(sql`lower(${t.name})`).where(live)]);

// ---- work ----
export const challans = pgTable('challans', {
  id: id(),
  challanNo: varchar('challan_no', { length: 40 }).notNull(),
  clientId: uuid('client_id').notNull().references(() => clients.id),
  challanDate: date('challan_date').notNull(),
  notes: text('notes'),
  status: challanStatus('status').notNull().default('active'),
  statusReasonId: uuid('status_reason_id').references(() => reasons.id),
  completedAt: ts('completed_at'),
  version: integer('version').notNull().default(1),
  requestId: requestId().unique(),
  createdBy: userRef('created_by').notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  ...softDelete(),
}, (t) => [
  uniqueIndex('challans_challan_no_key').on(t.challanNo).where(live),
  check('challans_reason_check', sql`${t.status} = 'active' OR ${t.statusReasonId} IS NOT NULL`),
  check('challans_version_check', sql`${t.version} > 0`),
  index('challans_date_idx').on(t.challanDate.desc()).where(live),
  index('challans_client_idx').on(t.clientId),
  index('challans_completed_idx').on(t.completedAt).where(live),
]);

export const challanItems = pgTable('challan_items', {
  id: id(),
  challanId: uuid('challan_id').notNull().references(() => challans.id),
  designId: uuid('design_id').notNull().references(() => designs.id),
  fabricId: uuid('fabric_id').references(() => fabrics.id),
  pieces: integer('pieces').notNull(),
  rate: numeric('rate', { precision: 12, scale: 2 }),
  position: smallint('position').notNull().default(0),
  ...softDelete(),
}, (t) => [
  uniqueIndex('challan_items_design_key').on(t.challanId, t.designId).where(live),
  check('challan_items_pieces_check', sql`${t.pieces} > 0`),
  check('challan_items_rate_check', sql`${t.rate} IS NULL OR ${t.rate} >= 0`),
  index('challan_items_design_idx').on(t.designId),
  index('challan_items_fabric_idx').on(t.fabricId),
]);

export const jobOrders = pgTable('job_orders', {
  id: id(),
  jobNo: varchar('job_no', { length: 40 }).notNull().unique(),
  challanId: uuid('challan_id').notNull().references(() => challans.id),
  jobWorkerId: uuid('job_worker_id').notNull().references(() => jobWorkers.id),
  department: department('department').notNull(),
  sentOn: date('sent_on').notNull(),
  dueOn: date('due_on').notNull(),
  cancelledAt: ts('cancelled_at'),
  requestId: requestId().unique(),
  createdBy: userRef('created_by').notNull(),
  createdAt: createdAt(),
  ...softDelete(),
}, (t) => [
  check('job_orders_due_check', sql`${t.dueOn} >= ${t.sentOn}`),
  index('job_orders_worker_idx').on(t.jobWorkerId),
  index('job_orders_challan_idx').on(t.challanId),
]);

export const jobOrderItems = pgTable('job_order_items', {
  id: id(),
  jobOrderId: uuid('job_order_id').notNull().references(() => jobOrders.id),
  challanItemId: uuid('challan_item_id').notNull().references(() => challanItems.id),
  piecesSent: integer('pieces_sent').notNull(),
  rate: numeric('rate', { precision: 12, scale: 2 }),
  ...softDelete(),
}, (t) => [
  uniqueIndex('job_order_items_line_key').on(t.jobOrderId, t.challanItemId).where(live),
  check('job_order_items_pieces_check', sql`${t.piecesSent} > 0`),
  check('job_order_items_rate_check', sql`${t.rate} IS NULL OR ${t.rate} >= 0`),
  index('job_order_items_item_idx').on(t.challanItemId),
]);

/** Append only. The pieces at each step are worked out from these rows (view item_step_balances). */
export const movements = pgTable('movements', {
  id: id(),
  challanItemId: uuid('challan_item_id').notNull().references(() => challanItems.id),
  kind: movementKind('kind').notNull(),
  fromStep: smallint('from_step'),
  toStep: smallint('to_step'),
  pieces: integer('pieces').notNull(),
  lossType: lossType('loss_type'),
  jobOrderItemId: uuid('job_order_item_id').references(() => jobOrderItems.id),
  reasonId: uuid('reason_id').references(() => reasons.id),
  note: text('note'),
  reversesId: uuid('reverses_id').references((): AnyPgColumn => movements.id),
  requestId: requestId(),
  byUserId: userRef('by_user_id').notNull(),
  createdAt: createdAt(),
}, (t) => [
  unique('movements_reverses_key').on(t.reversesId),
  unique('movements_request_key').on(t.requestId, t.challanItemId),
  check('movements_pieces_check', sql`${t.pieces} > 0`),
  check('movements_step_check', sql`coalesce(${t.fromStep}, ${t.toStep}) IS NOT NULL AND coalesce(${t.fromStep}, 0) BETWEEN 0 AND 10 AND coalesce(${t.toStep}, 0) BETWEEN 0 AND 10`),
  check('movements_forward_check', sql`${t.kind} <> 'forward' OR (${t.fromStep} IS NOT NULL AND ${t.toStep} = ${t.fromStep} + 1)`),
  check('movements_loss_check', sql`${t.kind} <> 'loss' OR (${t.lossType} IS NOT NULL AND ${t.fromStep} IS NOT NULL AND ${t.toStep} IS NULL)`),
  check('movements_undo_check', sql`${t.kind} <> 'undo' OR (${t.reversesId} IS NOT NULL AND ${t.reasonId} IS NOT NULL)`),
  index('movements_item_idx').on(t.challanItemId, t.createdAt),
  index('movements_date_idx').on(t.createdAt),
  index('movements_job_idx').on(t.jobOrderItemId),
]);

/** Pieces of each challan line at each step. Calculated by the database, never stored. */
export const itemStepBalances = pgView('item_step_balances', {
  challanItemId: uuid('challan_item_id').notNull(),
  step: smallint('step').notNull(),
  pieces: integer('pieces').notNull(),
}).existing();

export const challanLabels = pgTable('challan_labels', {
  challanId: uuid('challan_id').notNull().references(() => challans.id),
  labelId: uuid('label_id').notNull().references(() => labels.id),
  position: smallint('position').notNull().default(0),
  ...softDelete(),
}, (t) => [primaryKey({ columns: [t.challanId, t.labelId] }), index('challan_labels_label_idx').on(t.labelId)]);

// ---- refinish ----
export const refinishes = pgTable('refinishes', {
  id: id(),
  refinishNo: varchar('refinish_no', { length: 40 }).notNull(),
  challanId: uuid('challan_id').notNull().references(() => challans.id),
  parentId: uuid('parent_id').references((): AnyPgColumn => refinishes.id),
  reasonId: uuid('reason_id').notNull().references(() => reasons.id),
  notes: text('notes'),
  version: integer('version').notNull().default(1),
  requestId: requestId().unique(),
  createdBy: userRef('created_by').notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  ...softDelete(),
}, (t) => [
  uniqueIndex('refinishes_refinish_no_key').on(t.refinishNo).where(live),
  check('refinishes_parent_check', sql`${t.parentId} <> ${t.id}`),
  index('refinishes_date_idx').on(t.createdAt.desc()).where(live),
  index('refinishes_challan_idx').on(t.challanId),
  index('refinishes_parent_idx').on(t.parentId),
]);

export const refinishItems = pgTable('refinish_items', {
  id: id(),
  refinishId: uuid('refinish_id').notNull().references(() => refinishes.id),
  challanItemId: uuid('challan_item_id').notNull().references(() => challanItems.id),
  parentItemId: uuid('parent_item_id').references((): AnyPgColumn => refinishItems.id),
  pieces: integer('pieces').notNull(),
  completedPieces: integer('completed_pieces').notNull().default(0),
  deliveredPieces: integer('delivered_pieces').notNull().default(0),
  ...softDelete(),
}, (t) => [
  uniqueIndex('refinish_items_line_key').on(t.refinishId, t.challanItemId).where(live),
  check('refinish_items_pieces_check', sql`${t.pieces} > 0`),
  check('refinish_items_completed_check', sql`${t.completedPieces} BETWEEN 0 AND ${t.pieces}`),
  check('refinish_items_delivered_check', sql`${t.deliveredPieces} BETWEEN 0 AND ${t.completedPieces}`),
  index('refinish_items_item_idx').on(t.challanItemId),
  index('refinish_items_parent_idx').on(t.parentItemId),
]);

export const refinishMovements = pgTable('refinish_movements', {
  id: id(),
  refinishItemId: uuid('refinish_item_id').notNull().references(() => refinishItems.id),
  kind: movementKind('kind').notNull(),
  toStatus: refinishStatus('to_status').notNull(),
  pieces: integer('pieces').notNull(),
  reasonId: uuid('reason_id').references(() => reasons.id),
  note: text('note'),
  reversesId: uuid('reverses_id').references((): AnyPgColumn => refinishMovements.id),
  requestId: requestId(),
  byUserId: userRef('by_user_id').notNull(),
  createdAt: createdAt(),
}, (t) => [
  unique('refinish_movements_reverses_key').on(t.reversesId),
  unique('refinish_movements_request_key').on(t.requestId, t.refinishItemId, t.toStatus),
  check('refinish_movements_pieces_check', sql`${t.pieces} > 0`),
  check('refinish_movements_kind_check', sql`${t.kind} IN ('forward', 'undo')`),
  check('refinish_movements_undo_check', sql`${t.kind} = 'forward' OR (${t.reasonId} IS NOT NULL AND ${t.reversesId} IS NOT NULL)`),
  index('refinish_movements_item_idx').on(t.refinishItemId, t.createdAt),
]);

// ---- audit ----
export const auditLog = pgTable('audit_log', {
  id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
  userId: userRef('user_id').notNull(),
  action: varchar('action', { length: 40 }).notNull(),
  entity: varchar('entity', { length: 40 }).notNull(),
  entityId: uuid('entity_id'),
  before: jsonb('before'),
  after: jsonb('after'),
  ip: inet('ip'),
  createdAt: createdAt(),
}, (t) => [index('audit_log_date_idx').on(t.createdAt.desc()), index('audit_log_entity_idx').on(t.entity, t.entityId)]);
