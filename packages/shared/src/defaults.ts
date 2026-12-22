import type { BootstrapConfig, CompanyBranding } from './types.js';
import type { SystemAppearanceConfig } from './schemas.js';

export const DEFAULT_COMPANY_BRANDING: CompanyBranding = {
  legalName: 'FASTLINE Telecomunicaciones S.A.',
  tradeName: 'FASTLINE',
  logoLightUrl: null,
  logoDarkUrl: null,
  faviconUrl: null,
  supportEmail: 'soporte@fastline.local',
  locale: 'es',
};

export const DEFAULT_APPEARANCE_VERCEL: SystemAppearanceConfig = {
  presetName: 'vercel-minimal',
  defaultThemeMode: 'SYSTEM',
  allowUserThemeToggle: true,

  lightPrimaryColor: '#000000',
  lightPrimaryForeground: '#FFFFFF',
  lightSecondaryColor: '#18181B',
  lightAccentColor: '#0070F3',
  lightDangerColor: '#EE0000',
  lightBackgroundColor: '#FAFAFA',
  lightSurfaceColor: '#FFFFFF',

  darkPrimaryColor: '#FFFFFF',
  darkPrimaryForeground: '#000000',
  darkSecondaryColor: '#E4E4E7',
  darkAccentColor: '#3291FF',
  darkDangerColor: '#FF4545',
  darkBackgroundColor: '#000000',
  darkSurfaceColor: '#0A0A0A',

  borderRadius: '0.5rem',
  fontFamily: 'Geist',
  fontScale: 'normal',

  toastStyle: 'MINIMAL',
  toastPosition: 'TOP_RIGHT',
  toastDurationMs: 4000,
  toastShowProgress: true,

  modalStyle: 'CLEAN',
  modalPosition: 'CENTER',
  modalBackdrop: 'blur',
  modalAnimation: 'scale',

  tableStyle: 'MINIMAL_CLEAN',
  tableMobileLayout: 'stacked-cards',

  calendarStyle: 'MINIMAL_CLEAN',
  dateStyle: 'INPUT_ICON',
  numberInputStyle: 'STEPPER_SIDE',

  inputStyle: 'OUTLINED_CLEAN',
  contentModalStyle: 'CENTERED_CLEAN',
  offCanvasStyle: 'SLIDE_CLEAN',
};

export const DEFAULT_BOOTSTRAP_CONFIG: BootstrapConfig = {
  company: DEFAULT_COMPANY_BRANDING,
  appearance: DEFAULT_APPEARANCE_VERCEL,
  needsSetup: true,
  version: '0.1.0',
};
