/**
 * LICENCIA PROPIETARIA Y CONFIDENCIAL — CIG POS
 *
 * Titular de todos los derechos: © 2026 Emmanuel Caballero De La Rosa
 * (Tijuana, Baja California, México).
 * Contacto: caballeroemmanuel966@gmail.com · emmanuel@emmanuel-mx.com
 *
 * Queda ESTRICTAMENTE PROHIBIDO copiar, modificar, distribuir, sublicenciar,
 * vender, explotar comercialmente, realizar ingeniería inversa, descompilar
 * o desensamblar este software, así como eliminar u ocultar este aviso,
 * sin autorización previa, expresa y por escrito del titular.
 * Ver LICENSE.md para el texto completo de la licencia.
 */

/**
 * DTOs de entrada validados con Zod — la frontera de la aplicación.
 * Todo lo que entra a un caso de uso pasa por aquí (validación explícita).
 */

import { z } from 'zod';

/** UUID v4 canónico. */
export const UuidSchema = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, 'Debe ser un UUID válido');

/** Monto monetario: string canónico de hasta 19 dígitos enteros y 4 decimales. */
export const MoneyStringSchema = z.string().regex(/^-?\d{1,19}(\.\d{1,4})?$/, 'Monto debe ser string decimal de hasta 4 decimales (NUMERIC(19,4))');

/** Código ISO 4217. */
export const CurrencyCodeSchema = z.string().length(3, 'Código de moneda ISO 4217 (3 letras)').regex(/^[A-Z]{3}$/, 'Código de moneda en mayúsculas');

/** SKU. */
export const SkuSchema = z.string().regex(/^[A-Za-z0-9_-]{3,40}$/, 'SKU: 3-40 caracteres alfanuméricos, guion o guion bajo');

/** Tasa en puntos base (1 bps = 0.01%). */
export const BpsSchema = z.number().int().min(0).max(10000);

/** Email seguro (sin espacios). */
export const EmailSchema = z.string().email().max(254);

/** Contraseña: política de 12+ caracteres con mayúscula, minúscula, dígito y símbolo (NIST SP 800-63B). */
export const StrongPasswordSchema = z.string().min(12).max(128).regex(/[A-Z]/, 'requiere mayúscula').regex(/[a-z]/, 'requiere minúscula').regex(/\d/, 'requiere dígito').regex(/[^A-Za-z0-9]/, 'requiere símbolo');

/** Medios de pago. */
export const TenderTypeSchema = z.enum(['CASH', 'CARD', 'TRANSFER', 'CREDIT']);

/** Roles de usuario. */
export const UserRoleSchema = z.enum(['ADMIN', 'MANAGER', 'CASHIER', 'AUDITOR']);

/** Tipos de ubicación. */
export const LocationKindSchema = z.enum(['SALES_FLOOR', 'WAREHOUSE', 'STORAGE_ROOM']);

// ---------- Setup inicial ----------

export const CompleteSetupSchema = z.object({
  setupToken: z.string().min(32).max(128),
  businessName: z.string().min(2).max(200),
  adminEmail: EmailSchema,
  adminFullName: z.string().min(2).max(200),
  adminPassword: StrongPasswordSchema,
});

export type CompleteSetupInput = z.infer<typeof CompleteSetupSchema>;

export const SetupStatusSchema = z.object({}) as unknown as z.ZodType<Record<string, never>>;

// ---------- Autenticación ----------

export const LoginSchema = z.object({
  email: EmailSchema,
  password: z.string().min(1).max(128),
});
export type LoginInput = z.infer<typeof LoginSchema>;

// ---------- Organización ----------

export const CreateBusinessSchema = z.object({
  legalName: z.string().min(2).max(200),
  taxId: z.string().max(50).nullable().optional(),
});
export type CreateBusinessInput = z.infer<typeof CreateBusinessSchema>;

export const CreateStoreSchema = z.object({
  businessId: UuidSchema,
  name: z.string().min(1).max(150),
  address: z.string().max(500).nullable().optional(),
  phone: z.string().max(30).nullable().optional(),
});
export type CreateStoreInput = z.infer<typeof CreateStoreSchema>;

export const CreateLocationSchema = z.object({
  storeId: UuidSchema,
  name: z.string().min(1).max(150),
  kind: LocationKindSchema,
});
export type CreateLocationInput = z.infer<typeof CreateLocationSchema>;

export const CreateRegisterSchema = z.object({
  storeId: UuidSchema,
  locationId: UuidSchema,
  name: z.string().min(1).max(100),
});
export type CreateRegisterInput = z.infer<typeof CreateRegisterSchema>;

export const CreateCurrencySchema = z.object({
  businessId: UuidSchema,
  code: CurrencyCodeSchema,
  name: z.string().min(2).max(100),
  symbol: z.string().min(1).max(8),
  exchangeRateToBase: MoneyStringSchema,
  isBase: z.boolean(),
});
export type CreateCurrencyInput = z.infer<typeof CreateCurrencySchema>;

// ---------- Catálogo ----------

export const CreateProductSchema = z.object({
  businessId: UuidSchema,
  name: z.string().min(1).max(200),
  category: z.string().max(100).nullable().optional(),
  taxable: z.boolean(),
  variants: z.array(z.object({
    sku: SkuSchema,
    attributes: z.record(z.string()),
    reorderPoint: z.number().int().min(0).max(1_000_000),
  })).min(1).max(500),
});
export type CreateProductInput = z.infer<typeof CreateProductSchema>;

export const CreatePriceListSchema = z.object({
  businessId: UuidSchema,
  name: z.string().min(1).max(100),
  currency: CurrencyCodeSchema,
  isDefault: z.boolean(),
});
export type CreatePriceListInput = z.infer<typeof CreatePriceListSchema>;

export const SetPriceSchema = z.object({
  priceListId: UuidSchema,
  variantId: UuidSchema,
  price: MoneyStringSchema,
});
export type SetPriceInput = z.infer<typeof SetPriceSchema>;

export const AdjustStockSchema = z.object({
  variantId: UuidSchema,
  locationId: UuidSchema,
  delta: z.number().int().min(-1_000_000_000).max(1_000_000_000),
  reason: z.string().min(1).max(200),
});
export type AdjustStockInput = z.infer<typeof AdjustStockSchema>;

// ---------- Caja ----------

export const OpenCashSessionSchema = z.object({
  registerId: UuidSchema,
  openedBy: UuidSchema,
  openingFloat: MoneyStringSchema,
});
export type OpenCashSessionInput = z.infer<typeof OpenCashSessionSchema>;

export const CloseCashSessionSchema = z.object({
  cashSessionId: UuidSchema,
  countedCash: MoneyStringSchema,
  closedBy: UuidSchema,
});
export type CloseCashSessionInput = z.infer<typeof CloseCashSessionSchema>;

export const CashMovementSchema = z.object({
  cashSessionId: UuidSchema,
  amount: MoneyStringSchema,
  reason: z.string().min(1).max(200),
});
export type CashMovementInput = z.infer<typeof CashMovementSchema>;

// ---------- Ventas ----------

export const CreateSaleSchema = z.object({
  storeId: UuidSchema,
  registerId: UuidSchema,
  cashierId: UuidSchema,
  currency: CurrencyCodeSchema,
  creditAccountId: UuidSchema.nullable().optional(),
  lines: z.array(z.object({
    variantId: UuidSchema,
    quantity: z.number().int().min(1).max(100000),
    unitPrice: MoneyStringSchema,
    discount: MoneyStringSchema,
    taxRateBps: BpsSchema,
  })).min(1).max(1000),
  payments: z.array(z.object({
    tenderType: TenderTypeSchema,
    amount: MoneyStringSchema,
    reference: z.string().max(100).nullable().optional(),
  })).min(1).max(20),
});
export type CreateSaleInput = z.infer<typeof CreateSaleSchema>;

export const RefundSaleSchema = z.object({
  saleId: UuidSchema,
  reason: z.string().min(1).max(500),
});
export type RefundSaleInput = z.infer<typeof RefundSaleSchema>;

// ---------- Crédito ----------

export const CreateCreditAccountSchema = z.object({
  businessId: UuidSchema,
  storeId: UuidSchema,
  customerName: z.string().min(2).max(200),
  customerEmail: EmailSchema.nullable().optional(),
  creditLimit: MoneyStringSchema,
  currency: CurrencyCodeSchema,
});
export type CreateCreditAccountInput = z.infer<typeof CreateCreditAccountSchema>;

export const RegisterCreditPaymentSchema = z.object({
  creditAccountId: UuidSchema,
  amount: MoneyStringSchema,
  receivedBy: UuidSchema,
  note: z.string().max(300).nullable().optional(),
});
export type RegisterCreditPaymentInput = z.infer<typeof RegisterCreditPaymentSchema>;

// ---------- Reportes ----------

export const SalesSummaryQuerySchema = z.object({
  storeId: UuidSchema,
  from: z.string().datetime(),
  to: z.string().datetime(),
});
export type SalesSummaryQueryInput = z.infer<typeof SalesSummaryQuerySchema>;

/** Mensaje de validación de Zod → InvalidInputError de dominio. */
export function formatZodIssues(error: z.ZodError): string {
  return error.issues
    .map((i: z.ZodIssue): string => `${i.path.join('.') || '(raíz)'}: ${i.message}`)
    .join('; ');
}
