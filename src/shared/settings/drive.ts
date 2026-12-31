// Settings under `drive.`. Owned by the drive-time lane after wave 1.
// `docs/adr/0005-drive-time-map-and-address-lookup.md`, decisions 1 and 9.
import { z } from 'zod'
import { defineSettings, setting } from './define.ts'

export const driveSettings = defineSettings('drive', {
  'drive.batch_size': setting(z.number().int().min(1).max(3500), 500, 'How many parking spots one request works out in one call to the service.'),
  'drive.estimate_detour': setting(z.number().min(1).max(3), 1.3, 'How much longer a road is than the straight line, for an estimate.'),
  'drive.estimate_kmh': setting(z.number().min(10).max(130), 65, 'The speed an estimate assumes, in kilometres an hour.'),
  'drive.origin_round_decimals': setting(z.number().int().min(0).max(3), 2, "Decimal places the origin is rounded to before it is sent, so Home's exact point never leaves."),
  // The service's address has moved once already, so it is a setting (the research of 2026-12-31).
  'drive.service_url': setting(z.url(), 'https://api.heigit.org/openrouteservice/v2', "The drive-time service's base address."),
})
