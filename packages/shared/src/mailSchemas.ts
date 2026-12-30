import { z } from 'zod';

export const mailRecipientSchema = z.object({
  email: z.string().trim().email('Correo inválido'),
  name: z.string().trim().max(160).optional().nullable(),
  userId: z.string().trim().optional().nullable(),
});

export const mailAttachmentInputSchema = z.object({
  fileName: z.string().trim().min(1).max(255),
  mimeType: z.string().trim().min(1).max(120),
  sizeBytes: z.number().int().nonnegative().max(10 * 1024 * 1024),
  dataUrl: z
    .string()
    .min(1)
    .max(15 * 1024 * 1024)
    .regex(
      /^data:[a-z0-9.+-]+\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=\s]+$/i,
      'Adjunto debe ser un data URI base64 válido',
    ),
});

export const sendMailSchema = z.object({
  accountId: z.string().trim().optional().nullable(),
  draftId: z.string().trim().optional().nullable(),
  threadKey: z.string().trim().optional().nullable(),
  inReplyTo: z.string().trim().optional().nullable(),
  to: z.array(mailRecipientSchema).min(1, 'Agrega al menos un destinatario'),
  cc: z.array(mailRecipientSchema).optional().default([]),
  bcc: z.array(mailRecipientSchema).optional().default([]),
  subject: z.string().trim().max(300).default('(Sin asunto)'),
  bodyText: z.string().default(''),
  bodyHtml: z.string().optional().nullable(),
  attachments: z.array(mailAttachmentInputSchema).max(10).optional().default([]),
});

export const saveDraftSchema = z.object({
  draftId: z.string().trim().optional().nullable(),
  accountId: z.string().trim().optional().nullable(),
  threadKey: z.string().trim().optional().nullable(),
  inReplyTo: z.string().trim().optional().nullable(),
  to: z.array(mailRecipientSchema).optional().default([]),
  cc: z.array(mailRecipientSchema).optional().default([]),
  bcc: z.array(mailRecipientSchema).optional().default([]),
  subject: z.string().trim().max(300).optional().default(''),
  bodyText: z.string().optional().default(''),
  bodyHtml: z.string().optional().nullable(),
});

export const updateMailMessageSchema = z.object({
  isRead: z.boolean().optional(),
  isStarred: z.boolean().optional(),
  folder: z.enum(['INBOX', 'SENT', 'DRAFTS', 'STARRED', 'ARCHIVE', 'TRASH']).optional(),
  labelIds: z.array(z.string().trim()).optional(),
});

export const bulkMailActionSchema = z.object({
  ids: z.array(z.string().trim().min(1)).min(1).max(200),
  action: z.enum([
    'read',
    'unread',
    'star',
    'unstar',
    'archive',
    'trash',
    'restore',
    'deleteForever',
  ]),
});

export const createMailLabelSchema = z.object({
  name: z.string().trim().min(1, 'El nombre es requerido').max(40),
  color: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, 'Color HEX inválido')
    .default('#0070F3'),
});

export const updateMailLabelSchema = createMailLabelSchema.partial();

export const mailAccountSchema = z.object({
  label: z.string().trim().min(1, 'Etiqueta requerida').max(80),
  emailAddress: z.string().trim().email('Correo inválido'),
  senderName: z.string().trim().max(120).optional().nullable(),
  provider: z.enum(['SMTP_IMAP', 'GMAIL', 'OUTLOOK', 'CUSTOM']).default('CUSTOM'),
  isDefault: z.boolean().optional().default(false),
  isEnabled: z.boolean().optional().default(true),
  smtpHost: z.string().trim().min(1, 'Servidor SMTP requerido').max(255),
  smtpPort: z.number().int().min(1).max(65535).default(587),
  smtpSecure: z.boolean().default(false),
  smtpUser: z.string().trim().min(1, 'Usuario SMTP requerido').max(255),
  smtpPassword: z.string().optional(),
  imapEnabled: z.boolean().default(false),
  imapHost: z.string().trim().max(255).optional().nullable(),
  imapPort: z.number().int().min(1).max(65535).optional().nullable(),
  imapSecure: z.boolean().optional().nullable(),
  imapUser: z.string().trim().max(255).optional().nullable(),
  imapPassword: z.string().optional(),
  signatureHtml: z.string().max(10000).optional().nullable(),
});

export const mailPreferenceSchema = z.object({
  displayName: z.string().trim().max(120).optional().nullable(),
  internalSignature: z.string().max(10000).optional().nullable(),
  autoMarkRead: z.boolean().optional().default(true),
});
