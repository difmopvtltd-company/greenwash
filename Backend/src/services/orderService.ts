import { supabase } from '../config/supabase';
import { notificationService } from './notificationService';

/**
 * Money received on an order beyond its advance, e.g. via "Collect balance".
 * It has no column of its own, so work it out from what is no longer owed.
 */
export const getCollectedAfterAdvance = (order: {
  total_amount: number;
  advance_amount: number | null;
  balance_amount: number | null;
  payment_status: string;
}): number => {
  const owed = order.payment_status === 'paid' ? 0 : Number(order.balance_amount ?? order.total_amount);
  return Math.max(0, Number(order.total_amount) - Number(order.advance_amount || 0) - owed);
};

/** What is still owed. Money already collected can't push the balance below zero. */
export const getBalanceDue = (total: number, advance: number, collected: number): number =>
  collected > 0 ? Math.max(0, total - advance - collected) : total - advance;

export const orderService = {
  /**
   * Fetch all cloth types (pricing data)
   */
  async getAllClothTypes(vendorId?: string | null) {
    try {
      let query = supabase.from('cloth_types').select('*, categories(name)').order('name');
      if (vendorId) {
        query = query.or(`vendor_id.eq.${vendorId},vendor_id.is.null`);
      }

      const { data, error } = await query;
      if (error) {
        console.warn("orderService.getAllClothTypes error (likely missing categories table):", error);
        let fallbackQuery = supabase.from('cloth_types').select('*').order('name');
        if (vendorId) {
          fallbackQuery = fallbackQuery.or(`vendor_id.eq.${vendorId},vendor_id.is.null`);
        }
        const { data: fallbackData, error: fallbackError } = await fallbackQuery;
        if (fallbackError) throw fallbackError;
        return (fallbackData || []).map((x: any) => ({ ...x, categories: { name: 'Uncategorized' } }));
      }
      return data || [];
    } catch (err) {
      console.error("orderService.getAllClothTypes fatal:", err);
      throw err;
    }
  },

  async getAllCategories(vendorId?: string | null) {
    try {
      let query = supabase.from('categories').select('*').order('name');
      if (vendorId) {
        query = query.or(`vendor_id.eq.${vendorId},vendor_id.is.null`);
      }
      const { data } = await query;
      let categories = data || [];

      // A branch with no services of its own uses the full list. Shared services don't count as
      // its own, otherwise adding one shared service would hide all the others from that branch.
      if (vendorId && !categories.some(c => c.vendor_id === vendorId)) {
        const { data: allData } = await supabase.from('categories').select('*').order('name');
        if (allData && allData.length > 0) {
          categories = allData;
        }
      }

      // If still empty, return standard default categories so new vendors always see options
      if (categories.length === 0) {
        const defaultNames = ['Wash & Fold', 'Wash & Iron', 'Ironing Only', 'Dry Clean', 'Premium Laundry', 'Steam Iron'];
        categories = defaultNames.map((name, index) => ({
          id: `def-cat-${index + 1}`,
          name,
          vendor_id: vendorId ?? null
        }));
      }

      return categories;
    } catch (err) {
      console.warn("orderService.getAllCategories error:", err);
      const defaultNames = ['Wash & Fold', 'Wash & Iron', 'Ironing Only', 'Dry Clean', 'Premium Laundry', 'Steam Iron'];
      return defaultNames.map((name, index) => ({
        id: `def-cat-${index + 1}`,
        name,
        vendor_id: vendorId ?? null
      }));
    }
  },

  async getNextOrderNumber(vendorId?: string | null): Promise<number> {
    try {
      // Customers can't read other people's orders, so the database works it out
      const { data: next, error: rpcError } = await supabase.rpc('gw_next_order_number', { p_vendor_id: vendorId ?? null });
      if (!rpcError && next != null) return Number(next);

      // Fallback until 20261223_lock_down_database.sql has been run
      let query = supabase
        .from('orders')
        .select('order_number')
        .order('order_number', { ascending: false })
        .limit(1);

      if (vendorId) {
        query = query.eq('vendor_id', vendorId);
      }

      const { data } = await query;
      if (data && data.length > 0 && data[0].order_number != null) {
        return Number(data[0].order_number) + 1;
      }
    } catch (err) {
      console.warn("Error calculating next order number:", err);
    }
    // For a new vendor (no existing orders), order number starts from 1
    return 1;
  },

  async addCategory(name: string, vendorId?: string | null) {
    const { data, error } = await supabase
      .from('categories')
      .insert([{ name, vendor_id: vendorId ?? null }])
      .select()
      .single();

    if (error) throw error;
    return data;
  },

  async deleteCategory(id: string) {
    const { error } = await supabase
      .from('categories')
      .delete()
      .eq('id', id);
    if (error) throw error;
    return true;
  },

  async addClothType(item: any) {
    const { data, error } = await supabase.from('cloth_types').insert(item).select().single();
    if (error) throw error;
    return data;
  },

  async updateClothType(id: string, updates: any) {
    const { data, error } = await supabase.from('cloth_types').update(updates).eq('id', id).select().single();
    if (error) throw error;
    return data;
  },

  async deleteClothType(id: string) {
    const { error } = await supabase.from('cloth_types').delete().eq('id', id);
    if (error) throw error;
    return true;
  },

  /**
   * Fetch all orders with customer and item details.
   * Pass vendorId to scope results to a specific vendor.
   */
  async getAllOrders(vendorId?: string | null) {
    if (typeof window !== 'undefined' && localStorage.getItem('sb-demo-session') === 'true') {
      return [
        {
          id: 'demo-1',
          order_number: '1001',
          customers: { name: 'John Doe', mobile: '+91 9876543210' },
          branches: { name: 'Main Branch' },
          total_amount: 450,
          order_status: 'Ready',
          payment_status: 'paid',
          created_at: new Date().toISOString()
        },
        {
          id: 'demo-2',
          order_number: '1002',
          customers: { name: 'Alice Smith', mobile: '+91 9876543211' },
          branches: { name: 'Downtown Branch' },
          total_amount: 1200,
          order_status: 'Washing',
          payment_status: 'pending',
          created_at: new Date(Date.now() - 86400000).toISOString()
        },
        {
          id: 'demo-3',
          order_number: '1003',
          customers: { name: 'Bob Johnson', mobile: '+91 9876543212' },
          branches: { name: 'Main Branch' },
          total_amount: 850,
          order_status: 'Processing',
          payment_status: 'partially_paid',
          created_at: new Date(Date.now() - 172800000).toISOString()
        }
      ];
    }

    let query = supabase
      .from('orders')
      .select(`
        *,
        order_number,
        customers(id, name, mobile),
        branches(name),
        order_items(count)
      `)
      .order('created_at', { ascending: false })
      .limit(2000);

    if (vendorId) query = query.eq('vendor_id', vendorId);

    try {
      // One-time auto-fix for orphaned orders (orders with vendor_id = null)
      if (!vendorId) {
        supabase.from('vendors').select('id').limit(1).then(async ({ data: vData }) => {
          if (vData && vData.length > 0) {
            await supabase.from('orders').update({ vendor_id: vData[0].id }).is('vendor_id', null);
          }
        });
      }

      // Add a simple timeout to prevent indefinite hanging if Supabase is unreachable
      const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error("Supabase timeout")), 5000));
      const { data, error } = await Promise.race([query, timeoutPromise]) as any;
      if (error) throw error;
      return data || [];
    } catch (err) {
      console.error("Error fetching orders:", err);
      return []; // Return empty array instead of hanging
    }
  },

  /**
   * Fetch complete order details for printing
   */
  async getOrderById(id: string) {
    const { data, error } = await supabase
      .from('orders')
      .select(`
        *,
        order_number,
        customers (name, mobile, address),
        vendors (name, phone, address, vendor_payments(*)),
        branches (name, phone, address),
        order_items (
          id, cloth_type_id, quantity, wash_price, iron_price, dry_clean_price, subtotal, custom_item_name,
          cloth_types (name)
        )
      `)
      .eq('id', id)
      .single();
    if (error) throw error;
    return data;
  },

  /**
   * Fetch one receipt for the public link, without needing a login
   */
  async getPublicReceipt(id: string) {
    const { data, error } = await supabase.rpc('gw_public_receipt', { p_order_id: id });
    // PGRST202: function missing, i.e. 20261223_lock_down_database.sql has not been run yet
    if (error?.code === 'PGRST202') return this.getOrderById(id);
    if (error) throw error;
    if (!data) throw new Error('Receipt not found');
    return data;
  },

  /**
   * Create a new order with items
   */
  async createOrder(customerId: string, branchId: string, totalAmount: number, items: any[], advanceAmount: number = 0, discountAmount: number = 0, dueDate: string | null = null, vendorId?: string | null) {
    const netAmount = totalAmount; // Total amount passed already has discount subtract if was using grandTotal
    const balanceAmount = netAmount - advanceAmount;
    const paymentStatus = (advanceAmount >= netAmount && netAmount > 0) ? 'paid' : (advanceAmount > 0 ? 'partially_paid' : 'pending');

    // Calculate vendor-specific order number starting from 1 for new vendors
    const nextOrderNumber = await this.getNextOrderNumber(vendorId);

    // 1. Create the order
    const { data: order, error: orderError } = await supabase
      .from('orders')
      .insert([{
        order_number: nextOrderNumber,
        customer_id: customerId,
        branch_id: branchId,
        vendor_id: vendorId ?? null,
        total_amount: netAmount,
        advance_amount: advanceAmount,
        balance_amount: balanceAmount,
        discount_amount: discountAmount,
        due_date: dueDate,
        payment_status: paymentStatus
      }])
      .select()
      .single();

    if (orderError) throw orderError;

    // items logic ...
    const orderItems = items.map(item => ({
      order_id: order.id,
      cloth_type_id: item.cloth_type_id,
      custom_item_name: item.item_name,
      quantity: item.quantity,
      wash_price: item.wash_price,
      iron_price: item.iron_price,
      dry_clean_price: item.dry_clean_price || 0,
      subtotal: item.subtotal
    }));

    const { error: itemsError } = await supabase
      .from('order_items')
      .insert(orderItems);

    if (itemsError) throw itemsError;

    return order;
  },

  /**
   * Mark an order paid or unpaid, keeping balance_amount in step.
   * An unpaid order with an advance becomes 'partially_paid'.
   */
  async updatePaymentStatus(orderId: string, status: 'paid' | 'pending') {
    let updates: { payment_status: string; balance_amount: number } = { payment_status: 'paid', balance_amount: 0 };

    if (status === 'pending') {
      const { data: order, error: fetchError } = await supabase
        .from('orders')
        .select('total_amount, advance_amount')
        .eq('id', orderId)
        .single();
      if (fetchError) throw fetchError;

      const advance = Number(order.advance_amount || 0);
      const balance = Number(order.total_amount) - advance;
      if (balance <= 0) {
        throw new Error('The advance already covers this order. Edit the order and change the advance instead.');
      }
      updates = { payment_status: advance > 0 ? 'partially_paid' : 'pending', balance_amount: balance };
    }

    const { data, error } = await supabase
      .from('orders')
      .update(updates)
      .eq('id', orderId)
      .select();

    if (error) throw error;
    return data[0];
  },

  /**
   * Update an existing order and its items.
   * New items are saved before the old ones are removed, so a failure can't leave the order empty.
   */
  async updateOrder(orderId: string, orderData: any, items: any[]) {
    // Keep any balance that was already collected
    const { data: current, error: currentError } = await supabase
      .from('orders')
      .select('total_amount, advance_amount, balance_amount, payment_status')
      .eq('id', orderId)
      .single();

    if (currentError) throw currentError;

    const collected = getCollectedAfterAdvance(current);
    const paidSoFar = orderData.advanceAmount + collected;

    // 1. Remember the current items
    const { data: oldItems, error: oldItemsError } = await supabase
      .from('order_items')
      .select('id')
      .eq('order_id', orderId);

    if (oldItemsError) throw oldItemsError;

    // 2. Insert new items
    const orderItems = items.map(item => ({
      order_id: orderId,
      cloth_type_id: item.cloth_type_id,
      custom_item_name: item.item_name || item.custom_item_name,
      quantity: item.quantity,
      wash_price: item.wash_price,
      iron_price: item.iron_price,
      dry_clean_price: item.dry_clean_price || 0,
      subtotal: item.subtotal
    }));

    const { data: newItems, error: itemsError } = await supabase
      .from('order_items')
      .insert(orderItems)
      .select('id');

    if (itemsError) throw itemsError;

    const removeNewItems = async () => {
      const { error } = await supabase
        .from('order_items')
        .delete()
        .in('id', (newItems || []).map(i => i.id));
      if (error) console.error('Could not undo new order items:', error);
    };

    // 3. Update main order record
    const { error: orderError } = await supabase
      .from('orders')
      .update({
        customer_id: orderData.customerId,
        branch_id: orderData.branchId,
        total_amount: orderData.totalAmount,
        advance_amount: orderData.advanceAmount,
        balance_amount: getBalanceDue(orderData.totalAmount, orderData.advanceAmount, collected),
        discount_amount: orderData.discountAmount,
        due_date: orderData.dueDate,
        payment_status: (paidSoFar >= orderData.totalAmount && orderData.totalAmount > 0) ? 'paid' : (paidSoFar > 0 ? 'partially_paid' : 'pending'),
      })
      .eq('id', orderId);

    if (orderError) {
      await removeNewItems();
      throw orderError;
    }

    // 4. Remove the old items
    if (oldItems && oldItems.length > 0) {
      const { error: deleteError } = await supabase
        .from('order_items')
        .delete()
        .in('id', oldItems.map(i => i.id));

      if (deleteError) {
        await removeNewItems();
        throw deleteError;
      }
    }

    return { id: orderId };
  },

  /**
   * Update order lifecycle status
   */
  async updateOrderStatus(orderId: string, status: string) {
    // 1. Update the record
    const { data, error } = await supabase
      .from('orders')
      .update({ order_status: status })
      .eq('id', orderId)
      .select(`
        *,
        customers(id, name, mobile),
        branches(name)
      `);

    if (error) throw error;
    const order = data[0];

    // 2. Automate Notification if status is 'Ready'
    if (status === 'Ready' && order?.customers?.mobile) {
      const orderRef = order.order_number ? `GWC${order.order_number}` : 'GWC' + order.id.slice(0, 4).toUpperCase();
      const mobile = order.customers.mobile;

      const orderDate = new Date(order.created_at).toLocaleDateString('en-GB');
      const dueDate = order.due_date ? order.due_date.split('-').reverse().join('/') : orderDate;

      const message = `Greetings from Green Wash Co.\n` +
        `We are pleased to have you as a valuable customer. Your laundry order ${orderRef} is cleaned and ready for pickup at Green Wash Co.!\n\n` +
        `Invoice No:-${orderRef}\n` +
        `Order Date: ${orderDate}\n` +
        `Due Date: ${dueDate}\n\n` +
        `Total Amount: ₹${Number(order.total_amount).toLocaleString()}\n` +
        `Balance: ₹${Number(order.balance_amount || 0).toLocaleString()}\n\n` +
        `Please visit us during business hours. Thank you! 👕✨`;

      // Automated send (Simulated placeholder for now)
      await notificationService.sendAutomatedWhatsApp(mobile, message);
    }

    return order;
  },

  /**
   * Fetch aggregate statistics for the dashboard.
   * Pass vendorId to scope to a specific vendor (Vendor role).
   */
  async getDashboardStats(vendorId?: string | null) {
    if (typeof window !== 'undefined' && localStorage.getItem('sb-demo-session') === 'true') {
      const todaySales = 12500;
      return {
        totalCustomers: 124,
        totalOrders: 89,
        totalRevenue: 45000,
        pendingPayments: 5200,
        todaySales: todaySales,
        todayOrders: 15,
        salesTrend: [
          { date: new Date(Date.now() - 5 * 86400000).toISOString().split('T')[0], orders: 12, sales: 9000 },
          { date: new Date(Date.now() - 4 * 86400000).toISOString().split('T')[0], orders: 15, sales: 11000 },
          { date: new Date(Date.now() - 3 * 86400000).toISOString().split('T')[0], orders: 8, sales: 5000 },
          { date: new Date(Date.now() - 2 * 86400000).toISOString().split('T')[0], orders: 20, sales: 14000 },
          { date: new Date(Date.now() - 1 * 86400000).toISOString().split('T')[0], orders: 18, sales: 13500 },
          { date: new Date().toISOString().split('T')[0], orders: 15, sales: todaySales },
        ],
        branchPerformance: [
          { name: 'Main Branch', todayOrders: 10, todaySales: 8500, totalSales: 30000 },
          { name: 'Downtown Branch', todayOrders: 5, todaySales: 4000, totalSales: 15000 }
        ],
        recentOrders: [
          { id: '1', order_number: '1001', created_at: new Date().toISOString(), total_amount: 450, customer: { name: 'John Doe' } },
          { id: '2', order_number: '1002', created_at: new Date(Date.now() - 3600000).toISOString(), total_amount: 1200, customer: { name: 'Alice Smith' } },
          { id: '3', order_number: '1003', created_at: new Date(Date.now() - 7200000).toISOString(), total_amount: 850, customer: { name: 'Bob Johnson' } }
        ]
      };
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const oneYearAgo = new Date();
    oneYearAgo.setDate(oneYearAgo.getDate() - 365);
    oneYearAgo.setHours(0, 0, 0, 0);

    let customersQuery = supabase.from('customers').select('*', { count: 'exact', head: true });
    if (vendorId) customersQuery = customersQuery.eq('vendor_id', vendorId);

    let ordersQuery = supabase.from('orders')
      .select('total_amount, balance_amount, payment_status, created_at, branch_id, branches(name)')
      .gte('created_at', oneYearAgo.toISOString())
      .neq('order_status', 'Cancelled');
    if (vendorId) ordersQuery = ordersQuery.eq('vendor_id', vendorId);

    let recentOrdersQuery = supabase
      .from('orders')
      .select(`
        id,
        order_number,
        created_at,
        total_amount,
        customers (name)
      `)
      .neq('order_status', 'Cancelled')
      .order('created_at', { ascending: false })
      .limit(5);
    if (vendorId) recentOrdersQuery = recentOrdersQuery.eq('vendor_id', vendorId);

    const [
      { count: customerCount },
      { data: orders },
      { data: recentOrdersData }
    ] = await Promise.all([
      customersQuery,
      ordersQuery,
      recentOrdersQuery,
    ]);

    // Calculate sales trend for a longer period (365 days) to support various timeframes
    const rangeDays = 365;
    const trendMap = new Map();
    // Pre-fill last 365 days with 0s
    for (let i = rangeDays - 1; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const dateStr = d.toISOString().split('T')[0];
      trendMap.set(dateStr, { orders: 0, sales: 0 });
    }

    orders?.forEach(o => {
      const dateStr = new Date(o.created_at).toISOString().split('T')[0];
      if (trendMap.has(dateStr)) {
        const current = trendMap.get(dateStr);
        trendMap.set(dateStr, {
          orders: current.orders + 1,
          sales: current.sales + Number(o.total_amount)
        });
      }
    });

    const salesTrend = Array.from(trendMap.entries()).map(([date, data]) => ({
      date,
      ...data
    }));

    const stats = {
      totalCustomers: customerCount || 0,
      totalOrders: orders?.length || 0,
      totalRevenue: orders?.filter(o => o.payment_status === 'paid')
        .reduce((sum, o) => sum + Number(o.total_amount), 0) || 0,
      pendingPayments: orders?.filter(o => o.payment_status !== 'paid')
        .reduce((sum, o) => sum + Number(o.balance_amount), 0) || 0,
      todaySales: orders?.filter(o => new Date(o.created_at) >= today)
        .reduce((sum, o) => sum + Number(o.total_amount), 0) || 0,
      todayOrders: orders?.filter(o => new Date(o.created_at) >= today).length || 0,
      salesTrend,
      branchPerformance: [],
      recentOrders: (recentOrdersData || []).map((o: any) => ({
        ...o,
        customer: Array.isArray(o.customers) ? o.customers[0] : o.customers
      }))
    };

    return stats;
  },

  /**
   * Delete an order record
   */
  async deleteOrder(id: string) {
    const { error } = await supabase
      .from('orders')
      .delete()
      .eq('id', id);

    if (error) throw error;
    return true;
  },

  /**
   * Final payout - collect remaining balance
   */
  async collectBalance(orderId: string) {
    const { data, error } = await supabase
      .from('orders')
      .update({
        balance_amount: 0,
        payment_status: 'paid'
      })
      .eq('id', orderId)
      .select();

    if (error) throw error;
    return data[0];
  }
};
