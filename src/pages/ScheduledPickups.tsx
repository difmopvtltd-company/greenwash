import React, { useCallback, useEffect, useState } from 'react';
import { CalendarClock, Check, MapPin, Phone, RefreshCw, X } from 'lucide-react';
import { pickupService, type PickupStatus, type ScheduledPickup } from '@backend/services/pickupService';
import { vendorService } from '@backend/services/vendorService';
import { useAuth } from '../contexts/AuthContext';

const TABS: { value: PickupStatus | 'all'; label: string }[] = [
  { value: 'pending', label: 'New' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'all', label: 'All' },
];

const STATUS_COLOR: Record<PickupStatus, string> = {
  pending: 'bg-amber-50 text-amber-700',
  confirmed: 'bg-emerald-50 text-emerald-700',
  cancelled: 'bg-slate-100 text-slate-500',
};

const TYPE_LABEL: Record<ScheduledPickup['schedule_type'], string> = {
  one_time: 'One time',
  weekly: 'Every week from',
  monthly: 'Every month from',
};

const formatDate = (date: string) => date.split('-').reverse().join('/');

const isOverdue = (p: ScheduledPickup) => {
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return p.status === 'pending' && p.pickup_date < today;
};

const errorMessage = (err: unknown) => {
  const e = err as { code?: string; message?: string } | null;
  if (e?.code === 'PGRST205') return 'Scheduled pickups are not set up in the database yet.';
  return e?.message || 'Something went wrong. Please try again.';
};

const ScheduledPickups: React.FC = () => {
  const { role, vendorId, adminId } = useAuth();
  const [pickups, setPickups] = useState<ScheduledPickup[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<PickupStatus | 'all'>('pending');
  const [savingId, setSavingId] = useState<string | null>(null);

  const fetchPickups = useCallback(async () => {
    // Super admins see everything; everyone else only sees their own vendors
    if (role === 'super_admin') return pickupService.getPickups(null);
    if (role === 'admin') {
      const vendors = adminId ? await vendorService.getAllVendors(adminId) : [];
      return pickupService.getPickups(vendors.map(v => v.id));
    }
    return pickupService.getPickups(vendorId ? [vendorId] : []);
  }, [role, vendorId, adminId]);

  useEffect(() => {
    let current = true;
    fetchPickups()
      .then(data => { if (current) { setPickups(data); setError(''); } })
      .catch(err => { if (current) setError(errorMessage(err)); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [fetchPickups]);

  const handleRefresh = async () => {
    setLoading(true);
    try {
      setPickups(await fetchPickups());
      setError('');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const handleStatus = async (pickup: ScheduledPickup, status: PickupStatus) => {
    if (status === 'cancelled' && !window.confirm(`Cancel the pickup for ${pickup.customers?.name ?? 'this customer'}?`)) return;
    setSavingId(pickup.id);
    try {
      await pickupService.updateStatus(pickup.id, status);
      setPickups(prev => prev.map(p => (p.id === pickup.id ? { ...p, status } : p)));
      setError('');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSavingId(null);
    }
  };

  const visible = tab === 'all' ? pickups : pickups.filter(p => p.status === tab);

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <CalendarClock size={28} className="text-primary-600" />
          <div>
            <h2 className="text-2xl font-black text-slate-900">Scheduled Pickups</h2>
            <p className="text-sm text-slate-500">Pickups booked by customers, earliest first.</p>
          </div>
        </div>
        <button
          onClick={handleRefresh}
          disabled={loading}
          className="h-10 px-4 flex items-center gap-2 bg-white border border-slate-200 rounded-xl text-sm font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw size={16} className={loading ? 'animate-spin' : ''} /> Refresh
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        {TABS.map(({ value, label }) => {
          const count = value === 'all' ? pickups.length : pickups.filter(p => p.status === value).length;
          return (
            <button
              key={value}
              onClick={() => setTab(value)}
              className={`h-9 px-4 rounded-full text-xs font-black border ${tab === value
                ? 'bg-primary-600 text-white border-primary-600'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}
            >
              {label} ({count})
            </button>
          );
        })}
      </div>

      {error && <div role="alert" className="p-4 bg-red-50 text-red-700 rounded-xl text-sm font-bold">{error}</div>}

      {loading ? (
        <div className="flex justify-center py-16"><div className="w-8 h-8 border-4 border-slate-100 border-t-primary-500 rounded-full animate-spin" /></div>
      ) : visible.length === 0 ? (
        !error && <div className="card py-16 text-center text-slate-400 text-sm font-bold">No pickups here.</div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {visible.map(p => (
            <div key={p.id} className="card p-5 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-black text-slate-900">{p.customers?.name ?? 'Customer'}</p>
                  {role !== 'vendor' && <p className="text-xs text-slate-500">{p.vendors?.name ?? 'No vendor'}</p>}
                </div>
                <div className="flex gap-1.5 shrink-0">
                  {isOverdue(p) && <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-red-50 text-red-700">Overdue</span>}
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${STATUS_COLOR[p.status]}`}>
                    {p.status === 'pending' ? 'New' : p.status}
                  </span>
                </div>
              </div>

              <p className="text-sm font-bold text-slate-700">
                {TYPE_LABEL[p.schedule_type]}: {formatDate(p.pickup_date)}
                {p.pickup_time && <span className="block text-xs font-medium text-slate-500">{p.pickup_time}</span>}
              </p>
              {p.customers?.mobile && (
                <a href={`tel:${p.customers.mobile}`} className="flex items-center gap-2 text-sm text-primary-600 font-bold">
                  <Phone size={14} /> {p.customers.mobile}
                </a>
              )}
              {p.customers?.address && (
                <p className="flex items-start gap-2 text-sm text-slate-600"><MapPin size={14} className="mt-0.5 shrink-0" /> {p.customers.address}</p>
              )}
              {p.notes && <p className="text-sm text-slate-500 bg-slate-50 rounded-lg p-3">{p.notes}</p>}

              {p.status !== 'cancelled' && (
                <div className="flex gap-2 pt-1">
                  {p.status === 'pending' && (
                    <button
                      onClick={() => handleStatus(p, 'confirmed')}
                      disabled={savingId === p.id}
                      className="h-9 px-4 flex items-center gap-1.5 bg-primary-600 hover:bg-primary-700 text-white rounded-lg text-xs font-black disabled:opacity-50"
                    >
                      <Check size={14} /> Confirm
                    </button>
                  )}
                  <button
                    onClick={() => handleStatus(p, 'cancelled')}
                    disabled={savingId === p.id}
                    className="h-9 px-4 flex items-center gap-1.5 border border-slate-200 text-slate-600 hover:bg-slate-50 rounded-lg text-xs font-black disabled:opacity-50"
                  >
                    <X size={14} /> Cancel
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default ScheduledPickups;
