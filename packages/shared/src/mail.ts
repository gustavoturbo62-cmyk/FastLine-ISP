import type {
  MailAccountProvider,
  MailFolder,
  MailSyncStatus,
} from './enums.js';

export interface MailRecipient {
  email: string;
  name?: string | null;
  userId?: string | null;
}

export interface MailAttachmentItem {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  storageUrl?: string | null;
}

export interface MailLabelItem {
  id: string;
  name: string;
  color: string;
  messageCount?: number;
}

export interface MailAccountItem {
  id: string;
  label: string;
  emailAddress: string;
  senderName?: string | null;
  provider: MailAccountProvider;
  isDefault: boolean;
  isEnabled: boolean;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  hasSmtpPassword: boolean;
  imapEnabled: boolean;
  imapHost?: string | null;
  imapPort?: number | null;
  imapSecure?: boolean | null;
  imapUser?: string | null;
  hasImapPassword: boolean;
  lastSyncedAt?: string | null;
  lastSyncStatus: MailSyncStatus;
  lastSyncError?: string | null;
  lastTestedAt?: string | null;
  lastTestOk?: boolean | null;
  lastTestError?: string | null;
  signatureHtml?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MailPreferenceItem {
  displayName?: string | null;
  internalSignature?: string | null;
  autoMarkRead: boolean;
}

export interface MailMessageSummary {
  id: string;
  accountId?: string | null;
  source: 'INTERNAL' | 'EXTERNAL';
  threadKey: string;
  folder: MailFolder;
  fromName?: string | null;
  fromEmail: string;
  toRecipients: MailRecipient[];
  ccRecipients: MailRecipient[];
  subject: string;
  snippet: string;
  isRead: boolean;
  isStarred: boolean;
  isDraft: boolean;
  hasAttachments: boolean;
  sentAt?: string | null;
  receivedAt: string;
  labels: MailLabelItem[];
  threadCount?: number;
}

export interface MailMessageDetail extends MailMessageSummary {
  bccRecipients: MailRecipient[];
  bodyHtml?: string | null;
  bodyText: string;
  messageIdHeader?: string | null;
  inReplyTo?: string | null;
  previousFolder?: MailFolder | null;
  attachments: MailAttachmentItem[];
}

export interface MailFolderCounts {
  INBOX: number;
  unreadInbox: number;
  SENT: number;
  DRAFTS: number;
  STARRED: number;
  ARCHIVE: number;
  TRASH: number;
}

export interface MailContactSuggestion {
  id: string;
  fullName: string;
  email: string;
  avatarUrl?: string | null;
  kind: 'USER' | 'CUSTOMER';
  subtitle?: string | null;
}
