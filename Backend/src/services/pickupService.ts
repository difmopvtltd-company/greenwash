import { supabase } from '../config/supabase';

export type PickupStatus = 'pending' | 'confirmed' | 'cancelled';

export interface ScheduledPickup {
  id: string;
  vendor_id: string | null;
  schedule_type: 'one_time' | 'weekly' | 'monthly';
  pickup_date: string;
  pickup_time: string | null;
  notes: string | null;
  status: PickupStatus;
  customers: { name: string; mobile: string; address: string | null } | null;
  vendors: { name: string } | null;
}

export const pickupService = {
  /** Scheduled pickups, earliest first. Pass vendorIds to limit to those vendors; null means all. */
  async getPickups(vendorIds: string[] | null): Promise<ScheduledPickup[]> {
    if (vendorIds && vendorIds.length === 0) return [];

    let query = supabase
      .from('scheduled_orders')
      .select('id, vendor_id, schedule_type, pickup_date, pickup_time, notes, status, customers(name, mobile, address), vendors(name)')
      .order('pickup_date', { ascending: true });
    if (vendorIds) query = query.in('vendor_id', vendorIds);

    const { data, error } = await query;
    if (error) throw error;
    return (data || []) as unknown as ScheduledPickup[];
  },

  async updateStatus(id: string, status: PickupStatus): Promise<void> {
    // .single() turns "no row updated" (e.g. not allowed) into an error
    const { error } = await supabase
      .from('scheduled_orders')
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select('id')
      .single();
    if (error) throw error;
  },
};
