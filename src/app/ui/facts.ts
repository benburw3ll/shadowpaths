// The stored choices the shared parts show, by the names the database uses (docs/adr/0003).
export type ParkingKind = 'lot' | 'street' | 'pull-off'
export type Access = 'walkable' | 'view-only' | 'unknown' | 'private'
export type Dogs = 'allowed' | 'banned' | 'unknown'
export type Isolated = 'yes' | 'no' | 'unknown'
