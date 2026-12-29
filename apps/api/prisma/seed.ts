import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const prisma = new PrismaClient();

const SYSTEM_ROLES = [
  {
    slug: 'superadmin',
    name: 'Super Administrador',
    description: 'Acceso total a la plataforma, tenants, configuración global y actualizaciones.',
    permissions: [
      'dashboard.read',
      'settings.read',
      'settings.write',
      'users.read',
      'users.create',
      'users.update',
      'users.delete',
      'users.manage',
      'roles.read',
      'roles.manage',
      'tenants.read',
      'tenants.manage',
      'customers.read',
      'customers.create',
      'customers.update',
      'customers.delete',
      'services.read',
      'services.create',
      'services.update',
      'services.delete',
      'installations.read',
      'installations.create',
      'installations.update',
      'installations.delete',
      'messages.read',
      'messages.create',
      'messages.update',
      'messages.delete',
      'maps.read',
      'maps.create',
      'maps.update',
      'maps.delete',
      'inventory.read',
      'inventory.create',
      'inventory.update',
      'inventory.delete',
      'inventory.assign',
      'backpack.read',
      'backpack.read_all',
      'network.read',
      'network.manage',
      'backups.manage',
      'audit.read',
      'system.update',
    ],
    isSystem: true,
  },
  {
    slug: 'tenant_admin',
    name: 'Administrador de ISP',
    description: 'Administra su propio tenant (ISP), usuarios y configuraciones permitidas.',
    permissions: [
      'dashboard.read',
      'settings.read',
      'users.read',
      'users.create',
      'users.update',
      'users.manage',
      'customers.read',
      'customers.create',
      'customers.update',
      'customers.delete',
      'services.read',
      'services.create',
      'services.update',
      'services.delete',
      'installations.read',
      'installations.create',
      'installations.update',
      'installations.delete',
      'messages.read',
      'messages.create',
      'messages.update',
      'messages.delete',
      'maps.read',
      'maps.create',
      'maps.update',
      'maps.delete',
      'inventory.read',
      'inventory.create',
      'inventory.update',
      'inventory.delete',
      'inventory.assign',
      'backpack.read',
      'backpack.read_all',
      'network.read',
      'network.manage',
      'backups.manage',
      'audit.read',
    ],
    isSystem: true,
  },
  {
    slug: 'staff',
    name: 'Operador / Soporte',
    description: 'Acceso operativo básico y lectura de panel.',
    permissions: ['dashboard.read', 'users.read', 'customers.read', 'customers.create', 'customers.update', 'services.read', 'installations.read', 'installations.create', 'installations.update', 'messages.read', 'messages.create', 'messages.update', 'maps.read', 'maps.create', 'maps.update'],
    isSystem: true,
  },
  {
    slug: 'technician',
    name: 'Técnico',
    description: 'Personal técnico de campo con rol fijo: actas de instalación, mapa FTTH y atención operativa.',
    permissions: [
      'dashboard.read',
      'customers.read',
      'services.read',
      'installations.read',
      'installations.create',
      'installations.update',
      'maps.read',
      'maps.create',
      'maps.update',
      'messages.read',
      'messages.create',
      'backpack.read',
    ],
    isSystem: true,
  },
  {
    slug: 'user',
    name: 'Usuario estándar',
    description: 'Acceso básico de solo lectura.',
    permissions: ['dashboard.read', 'customers.read', 'services.read', 'installations.read', 'messages.read', 'maps.read'],
    isSystem: true,
  },
];

const DEFAULT_PLANS = [
  {
    code: 'free',
    name: 'Starter ISP',
    priceMonthly: 0,
    maxUsers: 5,
    features: { maxSubscribers: 200, mikrotikSync: false, customDomain: false },
  },
  {
    code: 'pro',
    name: 'Pro ISP',
    priceMonthly: 4900,
    maxUsers: 25,
    features: { maxSubscribers: 2000, mikrotikSync: true, customDomain: true },
  },
  {
    code: 'enterprise',
    name: 'Enterprise ISP',
    priceMonthly: 14900,
    maxUsers: 200,
    features: { maxSubscribers: 50000, mikrotikSync: true, customDomain: true },
  },
];

async function main() {
  for (const role of SYSTEM_ROLES) {
    await prisma.role.upsert({
      where: { slug: role.slug },
      update: {
        name: role.name,
        description: role.description,
        permissions: role.permissions,
        isSystem: role.isSystem,
      },
      create: role,
    });
  }

  for (const plan of DEFAULT_PLANS) {
    await prisma.plan.upsert({
      where: { code: plan.code },
      update: {
        name: plan.name,
        priceMonthly: plan.priceMonthly,
        maxUsers: plan.maxUsers,
        features: plan.features,
      },
      create: plan,
    });
  }

  await prisma.companySettings.upsert({
    where: { id: 'default' },
    update: {},
    create: {
      id: 'default',
      legalName: 'FASTLINE Telecomunicaciones S.A.',
      tradeName: 'FASTLINE',
      supportEmail: 'soporte@fastline.local',
      country: 'CO',
      timezone: 'America/Bogota',
      currency: 'USD',
      locale: 'es',
    },
  });

  await prisma.systemAppearance.upsert({
    where: { id: 'default' },
    update: {},
    create: {
      id: 'default',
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
      modalBackdrop: 'blur',
      modalAnimation: 'scale',
      tableStyle: 'MINIMAL_CLEAN',
      tableMobileLayout: 'stacked-cards',
    },
  });

  await prisma.systemUpdateConfig.upsert({
    where: { id: 'default' },
    update: {},
    create: {
      id: 'default',
      repoUrl: '',
      branch: 'main',
      strategy: 'git_pull',
      autoBackupDb: true,
      runMigrations: false,
    },
  });

  console.log('✅ Seed idempotente de FASTLINE completado.');
}

main()
  .catch((err) => {
    console.error('❌ Error ejecutando seed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
