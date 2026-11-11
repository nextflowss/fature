declare module '@/functions/manageKitchen' {
  export function manageKitchen(payload: {
    action: string;
    source: string;
    id: string;
    organization_id: string;
    batch_id?: string;
    expected_status?: string;
  }): Promise<{ data: { ok?: boolean; error?: string } }>;
}