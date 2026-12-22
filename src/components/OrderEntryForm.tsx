import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Plus,
  Trash2,
  User,
  ChevronDown,
  X,
  AlertCircle,
  MessageCircle,
  Printer,
  Check
} from 'lucide-react';
import { customerService } from '@backend/services/customerService';
import { orderService, getBalanceDue, getCollectedAfterAdvance } from '@backend/services/orderService';
import { vendorService } from '@backend/services/vendorService';
import { notificationService } from '@backend/services/notificationService';
import { PrintReceipt } from './PrintReceipt';
import { receiptService } from '../lib/receiptService';
import { useLanguage } from '../contexts/LanguageContext';
import { useAuth } from '../contexts/AuthContext';

interface SaleRow {
  id: string;
  category: string;
  item_id: string;
  item_name: string;
  description: string;
  qty: number;
  unit: string;
  price: number;
  amount: number;
  /** Per-service prices of a saved item, kept so an edit doesn't turn iron or dry-clean into wash. */
  savedPrices?: { wash: number; iron: number; dryClean: number };
}

/** Split a row's single rate back into the per-service price columns. */
const getServicePrices = (row: SaleRow) => {
  const saved = row.savedPrices;
  if (saved) {
    if (saved.wash + saved.iron + saved.dryClean === row.price) {
      return { wash_price: saved.wash, iron_price: saved.iron, dry_clean_price: saved.dryClean };
    }
    // Rate was changed: keep it on the same service when there was only one
    if (saved.dryClean > 0 && !saved.wash && !saved.iron) return { wash_price: 0, iron_price: 0, dry_clean_price: row.price };
    if (saved.iron > 0 && !saved.wash && !saved.dryClean) return { wash_price: 0, iron_price: row.price, dry_clean_price: 0 };
  }
  return { wash_price: row.price, iron_price: 0, dry_clean_price: 0 };
};

const formatDateSafe = (dateStr: any) => {
  if (!dateStr || typeof dateStr !== 'string') return '';
  const parts = dateStr.split('-');
  if (parts.length < 3) return dateStr;
  return parts.reverse().join('/');
};

interface OrderEntryFormProps {
  onClose: () => void;
  onSuccess: () => void;
  onPrintSuccess?: (orderId: string) => void;
  editOrderId?: string;
}

export const OrderEntryForm: React.FC<OrderEntryFormProps> = ({ onClose, onSuccess, onPrintSuccess, editOrderId }) => {
  const navigate = useNavigate();
  const { t } = useLanguage();
  const { vendorId } = useAuth();
  const [customers, setCustomers] = useState<any[]>([]);
  const [clothTypes, setClothTypes] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [vendorPayment, setVendorPayment] = useState<any>(null);
  const [vendorData, setVendorData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [isPreviewMode, setIsPreviewMode] = useState(false);
  const [currentEditOrderId, setCurrentEditOrderId] = useState(editOrderId);
  const [editOrderBranchId, setEditOrderBranchId] = useState<string | null>(null);

  useEffect(() => {
    setCurrentEditOrderId(editOrderId);
  }, [editOrderId]);

  // Form State
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState<any>(null);
  const [customerSearch, setCustomerSearch] = useState('');
  const [isCustomerDropdownOpen, setIsCustomerDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdown on click outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsCustomerDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const cleanSearch = customerSearch.replace(/\D/g, '');
  const last10Search = cleanSearch.length >= 10 ? cleanSearch.slice(-10) : cleanSearch;

  const filteredCustomers = customers.filter(c => {
    const nameMatch = c.name?.toLowerCase().includes(customerSearch.toLowerCase());
    const mobileMatch = c.mobile && (
      c.mobile.includes(customerSearch) || 
      (cleanSearch && c.mobile.replace(/\D/g, '').includes(cleanSearch)) ||
      (last10Search && c.mobile.replace(/\D/g, '').includes(last10Search))
    );
    return nameMatch || mobileMatch;
  });

  const handleSelectCustomer = (c: any) => {
    setSelectedCustomerId(c.id);
    setSelectedCustomer(c);
    setCustomerSearch(c.name);
    setIsCustomerDropdownOpen(false);
  };
  const [orderDate, setOrderDate] = useState(new Date().toISOString().split('T')[0]);
  const [dueDate, setDueDate] = useState(new Date(Date.now() + 86400000 * 3).toISOString().split('T')[0]);
  const [orderNo, setOrderNo] = useState(() => Math.floor(1000 + Math.random() * 9000).toString());
  const [isSuccess, setIsSuccess] = useState(false);
  const [createdOrderId, setCreatedOrderId] = useState('');
  const [createdOrder, setCreatedOrder] = useState<any>(null);
  const [advanceAmount, setAdvanceAmount] = useState(0);
  const [collectedAmount, setCollectedAmount] = useState(0); // Paid after the advance, on a saved order
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);

  const [rows, setRows] = useState<SaleRow[]>([
    { id: '1', category: '', item_id: '', item_name: '', description: '', qty: 1, unit: 'PCS', price: 0, amount: 0 }
  ]);

  const [discount, setDiscount] = useState(0);
  const [discountType, setDiscountType] = useState<'amount' | 'percentage'>('amount');

  // Coin Redemption State
  const [redeemCoinsChecked, setRedeemCoinsChecked] = useState(false);
  const [coinsToRedeem, setCoinsToRedeem] = useState(0);

  // Wallet Payment State
  const [useWalletChecked, setUseWalletChecked] = useState(false);
  const [walletAmountToUse, setWalletAmountToUse] = useState(0);

  // Quick Wallet Topup Modal State
  const [isWalletTopupOpen, setIsWalletTopupOpen] = useState(false);
  const [walletTopupAmount, setWalletTopupAmount] = useState(0);
  const [addingWalletTopup, setAddingWalletTopup] = useState(false);

  const handleWalletTopupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomerId || walletTopupAmount <= 0) return;
    setAddingWalletTopup(true);
    try {
      const updated = await customerService.updateCustomerWallet(selectedCustomerId, walletTopupAmount);
      const newBal = Number(updated?.wallet_balance ?? updated?.coins ?? 0);
      setSelectedCustomer((prev: any) => prev ? { ...prev, wallet_balance: newBal } : null);
      setCustomers(prev => prev.map(c => c.id === selectedCustomerId ? { ...c, wallet_balance: newBal } : c));
    } catch (err: any) {
      console.error("Wallet topup error:", err);
      alert("Wallet top-up failed: " + (err.message || "Could not update balance in database. Check Supabase connection/columns."));
    } finally {
      setIsWalletTopupOpen(false);
      setWalletTopupAmount(0);
      setAddingWalletTopup(false);
    }
  };

  // Additional Charges State
  const [additionalCharges, setAdditionalCharges] = useState<{ label: string, amount: number }[]>([]);
  const [showCustomCharge, setShowCustomCharge] = useState(false);
  const [customChargeLabel, setCustomChargeLabel] = useState('');
  const [customChargeAmount, setCustomChargeAmount] = useState(0);

  const togglePredefinedCharge = (label: string, amount: number) => {
    setAdditionalCharges(prev => {
      const exists = prev.find(c => c.label === label);
      if (exists) {
        return prev.filter(c => c.label !== label);
      } else {
        return [...prev, { label, amount }];
      }
    });
  };

  const addCustomCharge = () => {
    if (customChargeLabel && customChargeAmount > 0) {
      setAdditionalCharges(prev => [...prev, { label: customChargeLabel, amount: customChargeAmount }]);
      setCustomChargeLabel('');
      setCustomChargeAmount(0);
      setShowCustomCharge(false);
    }
  };

  const removeCharge = (label: string) => {
    setAdditionalCharges(prev => prev.filter(c => c.label !== label));
  };

  const updateChargeAmount = (label: string, newAmount: number) => {
    setAdditionalCharges(prev => prev.map(c =>
      c.label === label ? { ...c, amount: newAmount } : c
    ));
  };

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      try {
        console.log("Fetching data for Order Entry...");

        // Fetch customers
        try {
          const cData = await customerService.getAllCustomers(true, null); // Load all customers globally
          console.log("Customers loaded:", cData?.length || 0);
          setCustomers(cData || []);
        } catch (cErr) {
          console.error("Error loading customers:", cErr);
        }

        // Fetch cloth types
        try {
          const ctData = await orderService.getAllClothTypes(vendorId);
          console.log("Cloth types loaded:", ctData?.length || 0);
          setClothTypes(ctData || []);
        } catch (ctErr) {
          console.error("Error loading cloth types:", ctErr);
        }

        // Fetch categories
        try {
          const catData = await orderService.getAllCategories(vendorId);
          console.log("Categories loaded:", catData?.length || 0);
          setCategories(catData || []);
        } catch (catErr) {
          console.error("Error loading categories (might be missing table):", catErr);
          setCategories([]);
        }

        // Fetch vendor info & payment info for receipt header and QR
        try {
          if (vendorId) {
            const [payment, vData] = await Promise.all([
              vendorService.getVendorPayment(vendorId).catch(() => null),
              vendorService.getVendorById(vendorId).catch(() => null)
            ]);
            setVendorPayment(payment);
            setVendorData(vData);
          }
        } catch (payErr) {
          console.error("Error loading vendor info:", payErr);
        }

        // Fetch next order number if creating a new order
        try {
          if (!editOrderId) {
            const nextNum = await orderService.getNextOrderNumber(vendorId);
            setOrderNo(nextNum.toString());
          }
        } catch (noErr) {
          console.error("Error loading next order number:", noErr);
        }

      } catch (err) {
        console.error("Unexpected error in fetchData:", err);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [vendorId, editOrderId]);

  // Weekly Off Day Helper
  const getValidDueDate = (baseDateStr: string, vId: string): string => {
    if (!vId) return baseDateStr;
    const offDayConfig = localStorage.getItem(`weekly_off_day_${vId}`);
    if (!offDayConfig || offDayConfig === 'none') return baseDateStr;
    
    const offDayIndex = parseInt(offDayConfig, 10);
    let date = new Date(baseDateStr);
    
    for (let i = 0; i < 10; i++) {
      if (date.getDay() === offDayIndex) {
        date.setDate(date.getDate() + 1);
      } else {
        break;
      }
    }
    return date.toISOString().split('T')[0];
  };

  useEffect(() => {
    if (vendorId) {
      setDueDate(prev => getValidDueDate(prev, vendorId));
    }
  }, [vendorId]);

  const handleDueDateChange = (val: string) => {
    if (!val) return;
    
    if (vendorId) {
      const offDayConfig = localStorage.getItem(`weekly_off_day_${vendorId}`);
      if (offDayConfig && offDayConfig !== 'none') {
        const offDayIndex = parseInt(offDayConfig, 10);
        const selectedDate = new Date(val);
        if (selectedDate.getDay() === offDayIndex) {
          const daysOfWeek = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
          const dayNameKey = daysOfWeek[offDayIndex];
          const localizedDay = t(dayNameKey);
          
          const warningTemplate = t('shop_closed_warning');
          const finalMsg = warningTemplate.replace('{day}', localizedDay);
          alert(finalMsg);
          
          const adjustedVal = getValidDueDate(val, vendorId);
          setDueDate(adjustedVal);
          return;
        }
      }
    }
    setDueDate(val);
  };

  const handleOrderDateChange = (val: string) => {
    setOrderDate(val);
    if (val) {
      const baseDate = new Date(val);
      const calculatedDue = new Date(baseDate.getTime() + 86400000 * 3).toISOString().split('T')[0];
      const validDue = getValidDueDate(calculatedDue, vendorId || '');
      setDueDate(validDue);
    }
  };

  // Fetch Edit Data
  useEffect(() => {
    const fetchEditData = async () => {
      if (!currentEditOrderId) return;
      try {
        setLoading(true);
        const order = await orderService.getOrderById(currentEditOrderId);
        if (order) {
          setSelectedCustomerId(order.customer_id);
          setSelectedCustomer(order.customers);
          setEditOrderBranchId(order.branch_id || null);
          setCustomerSearch(order.customers?.name || '');
          setOrderDate(new Date(order.created_at).toISOString().split('T')[0]);
          setDueDate(order.due_date || '');
          setOrderNo(order.order_number || '');
          setAdvanceAmount(order.advance_amount || 0);
          setCollectedAmount(getCollectedAfterAdvance(order));
          setDiscount(order.discount_amount || 0);
          setDiscountType('amount'); // Default for imported

          // Map Items
          const mappedRows: SaleRow[] = order.order_items
            .filter((item: any) => !item.custom_item_name?.startsWith('[CHARGE]'))
            .map((item: any) => ({
              id: item.id,
              category: item.dry_clean_price > 0 ? 'Dry Clean' : item.wash_price > 0 && item.iron_price > 0 ? 'Wash & Iron' : item.wash_price > 0 ? 'Wash' : 'Iron',
              item_id: item.cloth_type_id || 'custom',
              item_name: item.custom_item_name || item.cloth_types?.name || '',
              description: '',
              qty: item.quantity,
              unit: 'PCS',
              price: (item.wash_price || 0) + (item.iron_price || 0) + (item.dry_clean_price || 0),
              amount: item.subtotal,
              savedPrices: { wash: item.wash_price || 0, iron: item.iron_price || 0, dryClean: item.dry_clean_price || 0 }
            }));

          if (mappedRows.length > 0) setRows(mappedRows);

          // Map Charges
          const mappedCharges = order.order_items
            .filter((item: any) => item.custom_item_name?.startsWith('[CHARGE]'))
            .map((item: any) => ({
              label: item.custom_item_name.replace('[CHARGE] ', ''),
              amount: item.subtotal
            }));
          setAdditionalCharges(mappedCharges);
        }
      } catch (err) {
        console.error("Error fetching edit data:", err);
      } finally {
        setLoading(false);
      }
    };
    fetchEditData();
  }, [currentEditOrderId]);

  const handleAddRow = () => {
    const newRow: SaleRow = {
      id: Date.now().toString(),
      category: '',
      item_id: '',
      item_name: '',
      description: '',
      qty: 1,
      unit: 'PCS',
      price: 0,
      amount: 0
    };
    setRows([...rows, newRow]);
  };

  // Automatically append a new row when the last row has a category or item name selected
  useEffect(() => {
    const lastRow = rows[rows.length - 1];
    if (lastRow && (lastRow.category !== '' || lastRow.item_name !== '')) {
      const newRow: SaleRow = {
        id: (Date.now() + Math.random()).toString(),
        category: '',
        item_id: '',
        item_name: '',
        description: '',
        qty: 1,
        unit: 'PCS',
        price: 0,
        amount: 0
      };
      setRows(prev => [...prev, newRow]);
    }
  }, [rows]);

  const updateRow = (id: string, updates: Partial<SaleRow>) => {
    setRows(prev => prev.map(row => {
      if (row.id === id) {
        let updated = { ...row, ...updates };

        // A different item or category no longer matches the saved service prices
        if (updates.category !== undefined || updates.item_id !== undefined) {
          updated.savedPrices = undefined;
        }

        // 1. Handle Unit Toggle Logic
        if (updates.unit === 'KG') {
          updated.price = 80; // Force 80 for KG
        } else if (updates.unit === 'PCS') {
          // If switching from KG back to PCS, clear the 80 rate
          if (row.unit === 'KG' && updated.price === 80) {
            updated.price = 0;
          }
          updated.qty = Math.round(updated.qty); // Force integer for PCS
        }

        // 2. Additional enforcement for PCS
        if (updated.unit === 'PCS' && updates.qty !== undefined) {
          updated.qty = Math.round(updated.qty);
        }

        updated.amount = updated.qty * updated.price;
        return updated;
      }
      return row;
    }));
  };

  const removeRow = (id: string) => {
    if (rows.length > 1) {
      setRows(rows.filter(r => r.id !== id));
    }
  };

  const subtotal = rows.reduce((sum, row) => sum + row.amount, 0);
  const chargesTotal = additionalCharges.reduce((sum, c) => sum + c.amount, 0);
  const discountAmount = discountType === 'amount' ? discount : (subtotal * discount) / 100;
  const grandTotal = Math.max(0, Math.round(subtotal - discountAmount - coinsToRedeem + chargesTotal));
  const balanceDue = getBalanceDue(grandTotal, advanceAmount, collectedAmount);

  const handleSave = async () => {
    if (!selectedCustomerId) {
      return alert("Please select a customer first");
    }

    const validRows = rows.filter(r => r.item_name.trim() !== '');
    if (validRows.length === 0) {
      return alert("Please add at least one item to the order");
    }

    try {
      setLoading(true);
      const items = validRows.map(r => {
        return {
          cloth_type_id: (!r.item_id || r.item_id === 'custom') ? null : r.item_id,
          item_name: r.item_name,
          quantity: r.qty,
          ...getServicePrices(r), // New rows store their single rate in wash_price
          subtotal: r.amount
        };
      });

      // Merge additional charges as special items
      const finalItems = [
        ...items,
        ...additionalCharges.map(charge => ({
          cloth_type_id: null,
          item_name: `[CHARGE] ${charge.label}`,
          quantity: 1,
          wash_price: charge.amount,
          iron_price: 0,
          subtotal: charge.amount
        }))
      ];

      const effectiveVendorId = vendorId || selectedCustomer?.vendor_id || null;
      const effectiveBranchId = vendorId
        ? (vendorData?.branch_id || null)
        : (selectedCustomer?.branch_id || null);

      const finalOrderData = {
        customerId: selectedCustomerId,
        branchId: currentEditOrderId ? (editOrderBranchId || effectiveBranchId) : effectiveBranchId,
        totalAmount: grandTotal,
        advanceAmount,
        discountAmount,
        dueDate
      };

       let savedOrder: any = null;
      if (currentEditOrderId) {
        await orderService.updateOrder(currentEditOrderId, finalOrderData, finalItems);
        savedOrder = { id: currentEditOrderId, order_number: orderNo };
        setIsSuccess(true);
        setCreatedOrderId(currentEditOrderId);
        setCreatedOrder(savedOrder);
      } else {
        const order = await orderService.createOrder(
          selectedCustomerId,
          effectiveBranchId,
          grandTotal,
          finalItems,
          advanceAmount,
          discountAmount,
          dueDate,
          effectiveVendorId
        );
        savedOrder = order;
        setCreatedOrderId(order.id);
        setCreatedOrder(order);
        setIsSuccess(true);
        
        // Deduct redeemed coins from customer profile
        if (coinsToRedeem > 0) {
          await customerService.updateCustomerCoins(selectedCustomerId, -coinsToRedeem);
        }
        // Deduct used wallet balance from customer profile
        if (useWalletChecked && walletAmountToUse > 0) {
          await customerService.updateCustomerWallet(selectedCustomerId, -walletAmountToUse);
        }
      }

      // --- NEW: PDF GENERATION & AUTOMATED WHATSAPP SEND ---
      try {
        // We need to wait a tiny bit for the hidden receipt component to render in the DOM
        setTimeout(async () => {
          const currentOrderId = savedOrder?.id || currentEditOrderId;
          const currentOrderNo = savedOrder?.order_number || orderNo;
          const orderRef = currentOrderNo ? `GWC${currentOrderNo}` : 'GWC' + currentOrderId.slice(0, 4).toUpperCase();

          // Generate and Upload PDF
          const url = await receiptService.generateAndUploadReceipt('hidden-receipt-capture', orderRef);
          setPdfUrl(url);

          const balance = balanceDue.toLocaleString();
          const msg = `Greetings from Green Wash Co.\n` +
            `We are pleased to have you as a valuable customer. Please find the details of your transaction.\n` +
            `Invoice No:-${orderRef}\n\n` +
            `Sale Order :\n` +
            `Order Date: ${formatDateSafe(orderDate)}\n` +
            `Due Date: ${formatDateSafe(dueDate)}\n\n` +
            `Invoice Amount: ₹${grandTotal.toLocaleString()}\n` +
            `Balance: ₹${balance}\n\n` +
            (url ? `Download Digital Receipt (PDF): ${url}\n\n` : '') +
            `Thanks for doing business with us.\n` +
            `Regards,\n` +
            `Green Wash Co.`;

          await notificationService.sendAutomatedWhatsApp(selectedCustomer?.mobile || '', msg);
        }, 800);
      } catch (waErr) {
        console.error("PDF/WhatsApp generation failed, but order was saved.", waErr);
      }
      // ------------------------------------

    } catch (err) {
      console.error(err);
      alert("Failed to save order.");
    } finally {
      setLoading(false);
    }
  };

  const handleWhatsAppShare = () => {
    const orderRef = createdOrder?.order_number ? `GWC${createdOrder.order_number}` : 'GWC' + createdOrderId.slice(0, 4).toUpperCase();
    const total = grandTotal.toLocaleString();
    const balance = balanceDue.toLocaleString();

    const message = `Greetings from Green Wash Co.\n` +
      `We are pleased to have you as a valuable customer. Please find the details of your transaction.\n` +
      `Invoice No:-${orderRef}\n\n` +
      `Sale Order :\n` +
      `Order Date: ${formatDateSafe(orderDate)}\n` +
      `Due Date: ${formatDateSafe(dueDate)}\n\n` +
      `Invoice Amount: ₹${total}\n` +
      `Balance: ₹${balance}\n\n` +
      (pdfUrl ? `Download Digital Receipt (PDF): ${pdfUrl}\n\n` : '') +
      `Thanks for doing business with us.\n` +
      `Regards,\n` +
      `Green Wash Co.`;

    const phone = selectedCustomer?.mobile?.replace(/\D/g, '');
    if (!phone) return alert("Mobile number not found!");
    const cleanedPhone = phone.startsWith('91') ? phone : '91' + phone;
    const url = `https://wa.me/${cleanedPhone}?text=${encodeURIComponent(message)}`;
    window.open(url, '_blank');
  };

  const handlePrintRequest = () => {
    if (onPrintSuccess && createdOrderId) {
      onPrintSuccess(createdOrderId);
    } else {
      window.print();
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-0 lg:p-4 printable-container print:relative print:block print:p-0">
      <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-md print:hidden" onClick={isSuccess ? onSuccess : onClose} />

      <div className="relative w-full h-full lg:max-w-7xl lg:max-h-[95vh] bg-white lg:rounded-3xl overflow-hidden print:overflow-visible flex flex-col animate-slide-up print:static print:max-w-none print:max-h-none print:shadow-none print:rounded-none">

        {isSuccess && (
          <div className="absolute inset-0 z-[110] bg-white flex flex-col items-center justify-center p-8 animate-in fade-in zoom-in duration-300 text-center print:static print:p-0 print:animate-none">
            <div className="flex flex-col items-center justify-center print:hidden">
              <div className="w-20 h-20 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mb-6">
                <Check size={40} className="stroke-[3]" />
              </div>
              <h3 className="text-3xl font-black text-slate-900 mb-2">{t('order_saved')}</h3>
              <p className="text-slate-500 font-medium mb-12 max-w-sm">
                {t('transaction_recorded')} <b>{selectedCustomer?.name}</b>.
                {t('next_action')}
              </p>
              <div className="flex flex-col sm:flex-row gap-4 w-full max-w-md">
                <button onClick={handlePrintRequest} className="flex-1 h-14 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-2xl font-bold flex items-center justify-center gap-2 transition-all">
                  <Printer size={18} /> {t('print_receipt')}
                </button>
                <button onClick={handleWhatsAppShare} className="flex-1 h-14 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl font-bold flex items-center justify-center gap-2 transition-all">
                  <MessageCircle size={18} /> {t('whatsapp')}
                </button>
              </div>

              <button 
                type="button"
                onClick={() => {
                  setIsSuccess(false);
                  if (createdOrderId) {
                    setCurrentEditOrderId(createdOrderId);
                  }
                }}
                className="w-full max-w-md h-14 bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 rounded-2xl font-bold transition-all mt-4 text-xs uppercase tracking-wider flex items-center justify-center gap-2"
              >
                ◀ Correct / Edit Saved Order
              </button>

              <button onClick={onSuccess} className="w-full max-w-md h-14 bg-primary-600 hover:bg-primary-700 text-white rounded-2xl font-bold transition-all mt-4">
                {t('done_back')}
              </button>
            </div>
          </div>
        )}

        <div className="p-4 sm:p-6 border-b border-slate-100 bg-white flex items-center justify-between print:hidden">
          <div className="flex items-center gap-4">
            <div className="w-10 h-10 rounded-xl bg-primary-600 text-white flex items-center justify-center">
              <Plus size={24} />
            </div>
            <div>
              <h3 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight uppercase">{currentEditOrderId ? t('edit_bill') : t('new_sale_entry')}</h3>
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.2em] mt-0.5">{currentEditOrderId ? 'Update existing transaction' : 'Green Wash Co Ledger System'}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 bg-slate-50 hover:bg-slate-100 rounded-full text-slate-400 transition-colors">
            <X size={24} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto grid lg:grid-cols-12 print:hidden uppercase">
          <div className="lg:col-span-8 p-4 sm:p-8 space-y-8 scrollbar-hide">
            <div className="grid sm:grid-cols-2 gap-6">
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <div className="flex justify-between items-center ml-1">
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{t('assign_party')}</label>
                    <button
                      type="button"
                      onClick={() => navigate('/customers?add=true&returnTo=/orders?openEntry=true')}
                      className="text-[10px] font-bold text-primary-600 hover:text-primary-700 uppercase tracking-widest flex items-center gap-1 active:scale-95 transition-all"
                    >
                      <Plus size={10} strokeWidth={3} /> {t('add_customer')}
                    </button>
                  </div>
                  <div className="relative group" ref={dropdownRef}>
                    <User size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-primary-500" />
                    <input
                      type="text"
                      className="w-full h-11 pl-11 pr-10 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm font-bold appearance-none focus:bg-white focus:ring-4 focus:ring-primary-500/10 focus:border-primary-500 outline-none transition-all uppercase"
                      placeholder="Search Customer by Name or Mobile..."
                      value={customerSearch}
                      onFocus={() => setIsCustomerDropdownOpen(true)}
                      onChange={(e) => {
                        setCustomerSearch(e.target.value);
                        setIsCustomerDropdownOpen(true);
                        if (selectedCustomerId && e.target.value !== selectedCustomer?.name) {
                          setSelectedCustomerId('');
                          setSelectedCustomer(null);
                        }
                      }}
                    />
                    {selectedCustomerId ? (
                      <button
                        onClick={() => {
                          setSelectedCustomerId('');
                          setSelectedCustomer(null);
                          setCustomerSearch('');
                          setIsCustomerDropdownOpen(true);
                        }}
                        className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-rose-500 transition-colors"
                      >
                        <X size={14} />
                      </button>
                    ) : (
                      <ChevronDown size={14} className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400" />
                    )}

                    {isCustomerDropdownOpen && (
                      <div className="absolute top-full left-0 right-0 mt-2 bg-white border border-slate-100 rounded-2xl z-[120] max-h-64 overflow-y-auto overflow-x-hidden scrollbar-hide animate-in fade-in slide-in-from-top-2 duration-200">
                        {filteredCustomers.length > 0 ? (
                          filteredCustomers.map(c => (
                            <div
                              key={c.id}
                              onClick={() => handleSelectCustomer(c)}
                              className="p-3 hover:bg-slate-50 cursor-pointer flex items-center justify-between border-b border-slate-50 last:border-0 transition-colors"
                            >
                              <div className="flex flex-col">
                                <div className="flex items-center gap-1.5">
                                  <span className="text-xs font-black text-slate-900">{c.name}</span>
                                  {c.branch?.name && (
                                    <span className="text-[9px] font-black text-primary-600 bg-primary-50 px-1.5 py-0.5 rounded uppercase tracking-wider">
                                      {c.branch.name}
                                    </span>
                                  )}
                                </div>
                                <span className="text-[10px] font-bold text-slate-400">+{c.mobile}</span>
                              </div>
                              <div className="text-[9px] font-black text-primary-600 bg-primary-50 px-2 py-0.5 rounded-full uppercase tracking-tighter">SELECT</div>
                            </div>
                          ))
                        ) : (
                          <div className="p-5 text-center">
                            <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">No matching party found</p>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1 mb-1.5 block">Contact Detail</label>
                  <div className="w-full h-11 px-5 bg-slate-100/50 border border-slate-100 rounded-xl flex items-center text-xs font-bold text-slate-500">
                    {selectedCustomer?.mobile || 'Search party to load mobile...'}
                  </div>
                </div>
                {selectedCustomer && (
                  <div>
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1 mb-1.5 block">Assigned Branch</label>
                    <div className="w-full h-11 px-5 bg-slate-100/50 border border-slate-100 rounded-xl flex items-center text-xs font-bold text-slate-500 uppercase">
                      {selectedCustomer?.branch?.name || 'No Branch'}
                    </div>
                  </div>
                )}
              </div>

              {!selectedCustomer && (
                <div className="mt-4 p-3 bg-indigo-50/50 border border-indigo-100/60 rounded-2xl flex items-center gap-2 text-indigo-700">
                  <span className="text-sm">👛</span>
                  <span className="text-[10px] font-bold uppercase tracking-tight">
                    Select a customer above to view & use Wallet Balance / Coins
                  </span>
                </div>
              )}

              {selectedCustomer && (
                <div className="mt-4 p-4 bg-slate-50 border border-slate-200/80 rounded-2xl space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    
                    {/* 👛 Wallet Balance Box */}
                    <div className="p-3 bg-white border border-indigo-100 rounded-xl space-y-2 shadow-sm">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="text-base">👛</span>
                          <div>
                            <span className="text-[9px] font-black text-indigo-800 uppercase tracking-wider block">Wallet Balance</span>
                            <span className="text-xs font-black text-indigo-700">₹{(selectedCustomer.wallet_balance || 0).toLocaleString()}</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setIsWalletTopupOpen(true)}
                          className="text-[9px] font-black bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 px-2 py-1 rounded-lg uppercase tracking-wider transition-all"
                        >
                          + Add Money
                        </button>
                      </div>

                      {(selectedCustomer.wallet_balance || 0) > 0 && (
                        <div className="pt-1.5 border-t border-indigo-50 space-y-2">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-1.5">
                              <input
                                type="checkbox"
                                id="use-wallet-checkbox"
                                className="w-3.5 h-3.5 rounded text-indigo-600 focus:ring-indigo-500 border-indigo-300 cursor-pointer"
                                checked={useWalletChecked}
                                onChange={(e) => {
                                  const checked = e.target.checked;
                                  setUseWalletChecked(checked);
                                  if (checked) {
                                    const availableWallet = Number(selectedCustomer.wallet_balance || 0);
                                    const maxUsable = Math.min(availableWallet, grandTotal);
                                    setWalletAmountToUse(maxUsable);
                                    setAdvanceAmount(maxUsable);
                                  } else {
                                    setWalletAmountToUse(0);
                                    setAdvanceAmount(0);
                                  }
                                }}
                              />
                              <label htmlFor="use-wallet-checkbox" className="text-[10px] font-black text-indigo-900 uppercase cursor-pointer">
                                Pay Advance from Wallet
                              </label>
                            </div>
                            {useWalletChecked && (
                              <span className="text-[10px] font-black text-indigo-600">
                                -₹{walletAmountToUse}
                              </span>
                            )}
                          </div>

                          {useWalletChecked && (
                            <div className="space-y-1 pt-1 border-t border-indigo-50">
                              <label className="text-[9px] font-black text-indigo-800 uppercase tracking-widest block">Wallet Amount to Use (₹)</label>
                              <input
                                type="number"
                                min="0"
                                max={Math.min(Number(selectedCustomer.wallet_balance || 0), grandTotal)}
                                className="w-full h-8 px-2 bg-indigo-50/50 border border-indigo-200 rounded-lg text-xs font-bold focus:ring-2 focus:ring-indigo-500/20 outline-none text-indigo-900"
                                value={walletAmountToUse || ''}
                                onChange={(e) => {
                                  const val = Math.max(0, parseInt(e.target.value) || 0);
                                  const availableWallet = Number(selectedCustomer.wallet_balance || 0);
                                  const maxUsable = Math.min(availableWallet, grandTotal);
                                  const capped = Math.min(val, maxUsable);
                                  setWalletAmountToUse(capped);
                                  setAdvanceAmount(capped);
                                }}
                              />
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* 🪙 Reward Coins Box */}
                    <div className="p-3 bg-white border border-amber-100 rounded-xl space-y-2 shadow-sm">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="text-base">🪙</span>
                          <div>
                            <span className="text-[9px] font-black text-amber-800 uppercase tracking-wider block">Available Coins</span>
                            <span className="text-xs font-black text-amber-700">{selectedCustomer.coins || 0} Coins</span>
                          </div>
                        </div>
                        {(selectedCustomer.coins || 0) > 0 && (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="checkbox"
                              id="redeem-coins-checkbox"
                              className="w-3.5 h-3.5 rounded text-amber-600 focus:ring-amber-500 border-amber-300 cursor-pointer"
                              checked={redeemCoinsChecked}
                              onChange={(e) => {
                                setRedeemCoinsChecked(e.target.checked);
                                if (e.target.checked) {
                                  const maxRedeem = Math.min(selectedCustomer.coins, subtotal);
                                  setCoinsToRedeem(maxRedeem);
                                } else {
                                  setCoinsToRedeem(0);
                                }
                              }}
                            />
                            <label htmlFor="redeem-coins-checkbox" className="text-[10px] font-black text-amber-900 uppercase cursor-pointer">Redeem</label>
                          </div>
                        )}
                      </div>

                      {redeemCoinsChecked && (selectedCustomer.coins || 0) > 0 && (
                        <div className="space-y-1 pt-1 border-t border-amber-50">
                          <label className="text-[9px] font-black text-amber-800 uppercase tracking-widest block">Coins to Redeem</label>
                          <input
                            type="number"
                            min="0"
                            max={Math.min(selectedCustomer.coins, subtotal)}
                            className="w-full h-8 px-2 bg-amber-50/50 border border-amber-200 rounded-lg text-xs font-bold focus:ring-2 focus:ring-amber-500/20 outline-none text-amber-900"
                            value={coinsToRedeem}
                            onChange={(e) => {
                              const val = Math.min(
                                selectedCustomer.coins,
                                subtotal,
                                Math.max(0, parseInt(e.target.value) || 0)
                              );
                              setCoinsToRedeem(val);
                            }}
                          />
                        </div>
                      )}
                    </div>

                  </div>
                </div>
              )}

              <div className="bg-slate-50/50 p-6 rounded-3xl border border-slate-100 space-y-4">
                <div className="flex justify-between items-center text-xs font-bold">
                  <span className="text-slate-400 uppercase tracking-tight">Invoice No</span>
                  <span className="text-slate-900 font-black">GWC {orderNo}</span>
                </div>
                <div className="flex justify-between items-center text-xs font-bold">
                  <span className="text-slate-400 uppercase tracking-tight">Entry Date</span>
                  <input type="date" className="bg-transparent border-none text-right font-black focus:ring-0 p-0 text-slate-800 uppercase" value={orderDate} onChange={(e) => handleOrderDateChange(e.target.value)} />
                </div>
                <div className="flex justify-between items-center text-xs font-bold">
                  <span className="text-slate-400 uppercase tracking-tight">Delivery Date</span>
                  <input type="date" className="bg-transparent border-none text-right font-black focus:ring-0 p-0 text-primary-600 uppercase" value={dueDate} onChange={(e) => handleDueDateChange(e.target.value)} />
                </div>
              </div>
            </div>

            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-1.5 h-4 bg-primary-500 rounded-full" />
                  <h4 className="text-[10px] font-black text-slate-900 uppercase tracking-widest text-lg">Billing Items</h4>
                </div>
              </div>

              <div className="overflow-x-auto rounded-3xl border border-slate-100 bg-white">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50/50 border-b border-slate-100">
                      <th className="p-4 text-[10px] font-black text-slate-500 uppercase w-10 text-center">#</th>
                      <th className="p-4 text-[10px] font-black text-slate-500 uppercase w-32">Service</th>
                      <th className="p-4 text-[10px] font-black text-slate-500 uppercase w-48">Item Name</th>
                      <th className="p-4 text-[10px] font-black text-slate-500 uppercase w-20 text-center">Qty</th>
                      <th className="p-4 text-[10px] font-black text-slate-500 uppercase w-24 text-center">Unit</th>
                      <th className="p-4 text-[10px] font-black text-slate-500 uppercase w-28 text-right">Rate</th>
                      <th className="p-4 text-[10px] font-black text-slate-500 uppercase w-32 text-right">Amount</th>
                      <th className="p-4 w-10"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {rows.map((row, index) => (
                      <tr key={row.id} className="group hover:bg-slate-50/50">
                        <td className="p-2 text-center text-[10px] font-bold text-slate-400">{index + 1}</td>
                        <td className="p-2">
                          <div className="relative flex items-center">
                            <select
                              className="w-full h-9 pr-6 bg-transparent border-none rounded-lg text-xs font-bold focus:ring-0 appearance-none cursor-pointer uppercase"
                              value={row.category}
                              onChange={(e) => updateRow(row.id, { category: e.target.value, item_name: '', price: 0 })}
                            >
                              <option value="">Select Service...</option>
                              {categories.map(cat => (
                                <option key={cat.id} value={cat.name}>{cat.name}</option>
                              ))}
                            </select>
                            <ChevronDown size={12} className="absolute right-1.5 text-slate-400 pointer-events-none stroke-[3]" />
                          </div>
                        </td>
                        <td className="p-2">
                          <input
                            list={`items-list-${row.id}`}
                            className="w-full h-9 px-3 bg-transparent border-none rounded-lg text-xs font-bold focus:ring-2 focus:ring-primary-500/20 uppercase"
                            placeholder="Item name..."
                            value={row.item_name}
                            onChange={(e) => {
                              const val = e.target.value;
                              const item = clothTypes.find(x => x.name === val && (!row.category || x.categories?.name === row.category));
                              if (item) {
                                const price = Number(item.wash_price) || 0;
                                updateRow(row.id, { item_id: item.id, item_name: item.name, price });
                              } else {
                                updateRow(row.id, { item_name: val, item_id: 'custom' });
                              }
                            }}
                          />
                          <datalist id={`items-list-${row.id}`}>
                            {clothTypes
                              .filter(ct => !row.category || (ct.categories?.name === row.category))
                              .map(ct => <option key={ct.id} value={ct.name} />)
                            }
                          </datalist>
                        </td>
                        <td className="p-2">
                          <input
                            type="number"
                            step={row.unit === 'KG' ? "0.01" : "1"}
                            min="0"
                            className="w-full h-9 text-center bg-transparent border-none font-bold text-xs focus:ring-0"
                            value={row.qty}
                            onChange={(e) => {
                              const val = parseFloat(e.target.value) || 0;
                              updateRow(row.id, { qty: row.unit === 'PCS' ? Math.round(val) : val });
                            }}
                          />
                        </td>
                        <td className="p-2">
                          <div className="relative flex items-center justify-center">
                            <select
                              className="w-full h-9 pr-6 bg-transparent border-none rounded-lg text-[10px] font-black focus:ring-0 appearance-none cursor-pointer uppercase text-center"
                              value={row.unit}
                              onChange={(e) => updateRow(row.id, { unit: e.target.value })}
                            >
                              <option value="PCS">PCS</option>
                              <option value="KG">KG</option>
                            </select>
                            <ChevronDown size={10} className="absolute right-1.5 text-slate-400 pointer-events-none stroke-[3]" />
                          </div>
                        </td>
                        <td className="p-2 text-right">
                          <input
                            type="number" className="w-full h-9 text-right bg-transparent border-none font-bold text-xs focus:ring-0"
                            value={row.price} onChange={(e) => updateRow(row.id, { price: parseFloat(e.target.value) || 0 })}
                          />
                        </td>
                        <td className="p-2 text-right text-xs font-black text-slate-900 pr-4">₹{row.amount.toLocaleString()}</td>
                        <td className="p-2 text-center text-slate-300 hover:text-red-500 py-4">
                          <button onClick={() => removeRow(row.id)}><Trash2 size={14} /></button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <button onClick={handleAddRow} className="flex items-center gap-2 text-xs font-black text-primary-600 uppercase tracking-widest hover:text-primary-700 transition-colors ml-2">
                <Plus size={14} className="stroke-[3]" /> Add Another Line Item
              </button>
            </div>
          </div>

          <div className="lg:col-span-4 bg-slate-50/80 p-6 sm:p-8 flex flex-col justify-between border-t lg:border-t-0 uppercase">
            <div className="space-y-6">
              <div className="p-6 bg-white rounded-3xl border border-slate-100">
                <h5 className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-6 text-center">Checkout Summary</h5>
                <div className="space-y-4">
                  <div className="flex justify-between items-center text-xs font-bold text-slate-500">
                    <span>Subtotal</span> <span className="text-slate-900">₹ {subtotal.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between items-center text-xs font-bold text-slate-500">
                    <span>Adjust / Discount</span>
                    <div className="flex items-center gap-1">
                      <select
                        className="h-8 bg-slate-50 border border-slate-100 rounded-lg text-[10px] font-black px-1 uppercase focus:ring-0 outline-none cursor-pointer"
                        value={discountType}
                        onChange={(e) => setDiscountType(e.target.value as any)}
                      >
                        <option value="amount">₹</option>
                        <option value="percentage">%</option>
                      </select>
                      <input
                        type="number"
                        className="w-20 h-8 text-right bg-slate-50 border border-slate-100 rounded-lg text-[10px] font-black p-2 uppercase focus:ring-2 focus:ring-primary-500/20 outline-none"
                        value={discount}
                        onChange={(e) => setDiscount(parseFloat(e.target.value) || 0)}
                      />
                    </div>
                  </div>

                  {/* Additional Charges Section */}
                  <div className="pt-4 border-t border-slate-100 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{t('additional_charges')}</span>
                      <button
                        onClick={() => setShowCustomCharge(!showCustomCharge)}
                        className="text-[9px] font-black text-primary-600 uppercase"
                      >
                        {showCustomCharge ? t('cancel') : `+ ${t('custom')}`}
                      </button>
                    </div>

                    {showCustomCharge && (
                      <div className="space-y-2 animate-in fade-in slide-in-from-top-1">
                        <input
                          type="text"
                          placeholder={t('label_text')}
                          className="w-full h-8 px-3 bg-slate-50 border border-slate-100 rounded-lg text-[10px] font-bold outline-none uppercase"
                          value={customChargeLabel}
                          onChange={(e) => setCustomChargeLabel(e.target.value)}
                        />
                        <div className="flex gap-2">
                          <input
                            type="number"
                            placeholder={t('amount_text')}
                            className="flex-1 h-8 px-3 bg-slate-50 border border-slate-100 rounded-lg text-[10px] font-bold outline-none"
                            value={customChargeAmount || ''}
                            onChange={(e) => setCustomChargeAmount(parseFloat(e.target.value) || 0)}
                          />
                          <button
                            onClick={addCustomCharge}
                            className="h-8 px-3 bg-primary-600 text-white rounded-lg text-[10px] font-bold"
                          >
                            Add
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-1 gap-2">
                      {[
                        { label: 'Carrybag', amount: 10 },
                        { label: 'Delivery Charge', amount: 30 },
                        { label: 'Fast Service', amount: 50 }
                      ].map(charge => {
                        const currentCharge = additionalCharges.find(c => c.label === charge.label);
                        const isActive = !!currentCharge;
                        return (
                          <div
                            key={charge.label}
                            className={`flex items-center justify-between px-3 py-2 rounded-xl border transition-all ${isActive
                              ? 'bg-primary-600 border-primary-600 text-white'
                              : 'bg-slate-50 border-slate-100 text-slate-600 hover:border-primary-200 cursor-pointer'
                              }`}
                            onClick={() => !isActive && togglePredefinedCharge(charge.label, charge.amount)}
                          >
                            <span className="text-[9px] font-black uppercase tracking-tight" onClick={() => isActive && togglePredefinedCharge(charge.label, charge.amount)}>
                              {t(charge.label.toLowerCase().replace(' ', '_')) || charge.label}
                            </span>
                            <div className="flex items-center gap-2">
                              <div className="flex items-center gap-1 bg-white/10 px-1.5 py-0.5 rounded-lg">
                                <span className={`text-[10px] font-black ${isActive ? 'text-white' : 'text-slate-400'}`}>₹</span>
                                <input
                                  type="number"
                                  className={`w-10 bg-transparent border-none p-0 text-[10px] font-black focus:ring-0 ${isActive ? 'text-white' : 'text-slate-400'}`}
                                  value={isActive ? currentCharge.amount : charge.amount}
                                  onClick={(e) => e.stopPropagation()}
                                  onChange={(e) => {
                                    const val = parseFloat(e.target.value) || 0;
                                    if (isActive) {
                                      updateChargeAmount(charge.label, val);
                                    } else {
                                      // Optional: Allow editing even before toggle, but for now just toggle on edit
                                      setAdditionalCharges(prev => [...prev, { label: charge.label, amount: val }]);
                                    }
                                  }}
                                />
                              </div>
                              {isActive && (
                                <button
                                  onClick={(e) => { e.stopPropagation(); togglePredefinedCharge(charge.label, charge.amount); }}
                                  className="p-1 hover:bg-white/10 rounded-md"
                                >
                                  <X size={10} />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {additionalCharges.filter(c => !['Carrybag', 'Delivery Charge', 'Fast Service'].includes(c.label)).map(c => (
                      <div key={c.label} className="flex items-center justify-between px-3 py-2 bg-primary-50 border border-primary-100 rounded-xl">
                        <span className="text-[9px] font-black text-primary-900 uppercase">{c.label}</span>
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-black text-primary-600">₹{c.amount}</span>
                          <button onClick={() => removeCharge(c.label)} className="text-primary-300 hover:text-rose-500">
                            <X size={10} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                  {coinsToRedeem > 0 && (
                    <div className="flex justify-between items-center text-xs font-bold text-amber-600 bg-amber-50 p-2 rounded-xl border border-amber-100">
                      <span>Coins Redeemed</span>
                      <span>- ₹{coinsToRedeem}</span>
                    </div>
                  )}
                  {selectedCustomer && (
                    <div className="flex justify-between items-center text-xs font-bold text-indigo-700 bg-indigo-50/70 p-2 rounded-xl border border-indigo-100">
                      <span className="flex items-center gap-1.5 text-[10px] uppercase font-black">
                        👛 Wallet Balance
                      </span>
                      <span className="font-black text-indigo-800">
                        ₹{(selectedCustomer.wallet_balance || 0).toLocaleString()}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between items-center text-xs font-bold text-emerald-600 bg-emerald-50 p-2 rounded-xl border border-emerald-100">
                    <span>Advance Received</span>
                    <input type="number" className="w-20 h-8 text-right bg-white border border-emerald-200 rounded-lg text-[10px] font-black p-2 uppercase focus:ring-2 focus:ring-emerald-500/20" value={advanceAmount} onChange={(e) => setAdvanceAmount(parseFloat(e.target.value) || 0)} />
                  </div>
                  {collectedAmount > 0 && (
                    <div className="flex justify-between items-center text-xs font-bold text-emerald-600 px-2">
                      <span>Collected Later</span>
                      <span>₹ {collectedAmount.toLocaleString()}</span>
                    </div>
                  )}
                  <div className="pt-4 border-t border-slate-100 flex flex-col items-center">
                    <span className="text-[9px] font-black text-slate-400 mb-1 uppercase tracking-widest text-center">Remaining Balance</span>
                    <span className="text-2xl font-black text-red-500 tracking-tighter text-center">₹ {balanceDue.toLocaleString()}</span>
                  </div>
                  <div className="pt-2 flex flex-col items-center">
                    <span className="text-[9px] font-black text-slate-400 mb-1 uppercase tracking-widest text-center">Grand Total</span>
                    <span className="text-4xl font-black text-primary-600 tracking-tighter text-center">₹ {grandTotal.toLocaleString()}</span>
                  </div>
                </div>
              </div>
              <div className="p-5 bg-indigo-600 rounded-3xl text-white">
                <div className="flex items-center gap-3 mb-2">
                  <AlertCircle size={16} className="text-indigo-200" />
                  <h6 className="text-[10px] font-bold uppercase tracking-widest">Digital Ledger Note</h6>
                </div>
                <p className="text-[10px] text-indigo-100 leading-relaxed font-medium">Order is being recorded in live database. Receipt can be generated after saving.</p>
              </div>
            </div>
            <div className="space-y-3 mt-8">
              <button 
                type="button"
                onClick={() => setIsPreviewMode(true)} 
                disabled={loading || !selectedCustomerId || rows.filter(r => r.item_name.trim() !== '').length === 0} 
                className="w-full h-16 bg-primary-600 hover:bg-primary-700 text-white rounded-[2rem] active:scale-[0.98] transition-all disabled:opacity-50 disabled:grayscale flex flex-col items-center justify-center"
              >
                <span className="text-sm font-black tracking-widest uppercase">{currentEditOrderId ? t('update_order') : t('save_order')}</span>
                <span className="text-[8px] font-bold opacity-70 tracking-tighter">{currentEditOrderId ? t('confirm_changes') : t('confirm_transaction')} (Preview)</span>
              </button>
            </div>
          </div>
        </div>

        {isPreviewMode && (
          <div className="absolute inset-0 z-[120] bg-slate-900/60 backdrop-blur-md flex items-center justify-center p-4">
            <div className="relative w-full max-w-2xl bg-white rounded-3xl shadow-2xl p-6 overflow-y-auto max-h-[90vh] flex flex-col space-y-6 animate-in fade-in zoom-in-95 duration-200">
              
              {/* Header */}
              <div className="flex justify-between items-center border-b border-slate-100 pb-4">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-primary-50 text-primary-600 flex items-center justify-center font-bold">
                    📝
                  </div>
                  <div>
                    <h4 className="text-sm font-black text-slate-900 uppercase tracking-wider">Preview & Verify Bill</h4>
                    <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest mt-0.5">Please check all entries before saving</p>
                  </div>
                </div>
                <button 
                  type="button"
                  onClick={() => setIsPreviewMode(false)}
                  className="p-1.5 bg-slate-50 hover:bg-slate-100 rounded-full text-slate-400 transition-colors"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Customer Info */}
              <div className="grid grid-cols-2 gap-4 bg-slate-50 p-4 rounded-2xl border border-slate-100 text-xs text-left">
                <div>
                  <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest block mb-0.5">Customer Profile</span>
                  <span className="font-bold text-slate-900">{selectedCustomer?.name}</span>
                  <span className="text-slate-500 block">+{selectedCustomer?.mobile}</span>
                  {selectedCustomer?.branch?.name && (
                    <span className="text-[9px] font-black text-primary-600 bg-primary-50 px-1.5 py-0.5 rounded uppercase tracking-wider inline-block mt-1">
                      {selectedCustomer.branch.name}
                    </span>
                  )}
                </div>
                <div className="text-right">
                  <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest block mb-0.5">Order Metadata</span>
                  <span className="font-bold text-slate-900 block">Invoice No: GWC {orderNo}</span>
                  <span className="text-slate-500 block">Entry Date: {new Date(orderDate).toLocaleDateString('en-GB')}</span>
                  <span className="text-slate-500 block">Delivery: {new Date(dueDate).toLocaleDateString('en-GB')}</span>
                </div>
              </div>

              {/* Items Table */}
              <div className="border border-slate-100 rounded-2xl overflow-hidden bg-white">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 font-black text-slate-500 border-b border-slate-100">
                      <th className="p-3 w-8 text-center">#</th>
                      <th className="p-3">Service & Item</th>
                      <th className="p-3 text-center w-16">Qty</th>
                      <th className="p-3 text-center w-16">Unit</th>
                      <th className="p-3 text-right w-20">Rate</th>
                      <th className="p-3 text-right w-24">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50 font-semibold text-slate-700">
                    {rows.filter(r => r.item_name.trim() !== '').map((row, idx) => (
                      <tr key={row.id}>
                        <td className="p-3 text-center text-slate-400">{idx + 1}</td>
                        <td className="p-3">
                          <span className="font-black text-slate-950 uppercase">{row.category}</span>
                          <span className="text-slate-400 block uppercase text-[10px]">{row.item_name}</span>
                        </td>
                        <td className="p-3 text-center font-bold text-slate-900">{row.qty}</td>
                        <td className="p-3 text-center">{row.unit}</td>
                        <td className="p-3 text-right">₹ {row.price}</td>
                        <td className="p-3 text-right font-bold text-slate-900">₹ {row.amount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Summary details */}
              <div className="grid grid-cols-2 gap-6 pt-4 border-t border-slate-100 text-xs font-bold text-slate-600 text-left">
                <div className="space-y-2">
                  {additionalCharges.length > 0 && (
                    <div>
                      <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest block mb-1">Additional Charges</span>
                      <div className="space-y-1">
                        {additionalCharges.map((c, idx) => (
                          <div key={idx} className="flex justify-between">
                            <span className="font-medium">{c.label}</span>
                            <span>+ ₹ {c.amount}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {coinsToRedeem > 0 && (
                    <div className="flex justify-between text-amber-600 bg-amber-50 p-2 rounded-lg">
                      <span>Coins Redeemed</span>
                      <span>- ₹ {coinsToRedeem}</span>
                    </div>
                  )}
                </div>

                <div className="space-y-2 bg-slate-50/50 p-4 rounded-2xl border border-slate-100">
                  <div className="flex justify-between">
                    <span>Subtotal</span>
                    <span>₹ {subtotal}</span>
                  </div>
                  {discountAmount > 0 && (
                    <div className="flex justify-between text-rose-500">
                      <span>Discount</span>
                      <span>- ₹ {discountAmount}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-slate-900 font-extrabold text-sm pt-1.5 border-t border-slate-100">
                    <span>Grand Total</span>
                    <span>₹ {grandTotal}</span>
                  </div>
                  <div className="flex justify-between text-emerald-600 font-extrabold">
                    <span>Advance Paid</span>
                    <span>₹ {advanceAmount}</span>
                  </div>
                  {collectedAmount > 0 && (
                    <div className="flex justify-between text-emerald-600 font-extrabold">
                      <span>Collected Later</span>
                      <span>₹ {collectedAmount}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-rose-600 font-extrabold pt-1.5 border-t border-slate-100">
                    <span>Remaining Balance</span>
                    <span>₹ {balanceDue}</span>
                  </div>
                </div>
              </div>

              {/* Actions */}
              <div className="flex gap-4 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsPreviewMode(false)}
                  className="flex-1 h-12 rounded-2xl border border-slate-200 text-xs font-bold text-slate-500 hover:bg-slate-50 transition-colors uppercase tracking-wider"
                >
                  ◀ Correct / Edit Entry
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    setIsPreviewMode(false);
                    await handleSave();
                  }}
                  disabled={loading}
                  className="flex-[2] h-12 bg-primary-600 hover:bg-primary-700 text-white rounded-2xl text-xs font-black shadow-lg shadow-primary-600/20 active:scale-95 transition-all uppercase tracking-wider"
                >
                  {loading ? 'Saving...' : '✔ Confirm & Save Order'}
                </button>
              </div>

            </div>
          </div>
        )}

        {/* HIDDEN CAPTURE AREA FOR PDF GENERATION */}
        {isSuccess && (
          <div style={{ position: 'absolute', left: '-9999px', top: 0, width: '800px' }}>
            <div id="hidden-receipt-capture" style={{ background: 'white', padding: '20px' }}>
              <PrintReceipt isCapture={true} orderData={{
                orderNo: createdOrder?.order_number ? `GWC${createdOrder.order_number}` : 'GWC' + createdOrderId.slice(0, 4).toUpperCase(),
                date: new Date(createdOrder?.created_at || Date.now()).toLocaleDateString('en-GB'),
                dueDate: formatDateSafe(dueDate),
                customerName: selectedCustomer?.name || 'Customer',
                customerAddress: selectedCustomer?.address || '',
                customerPhone: selectedCustomer?.mobile || '',
                vendorName: vendorData?.name,
                vendorPhone: vendorData?.phone,
                vendorAddress: vendorData?.address,
                items: rows.filter(r => r.item_name.trim() !== '').map((r, idx) => ({
                  id: idx.toString(),
                  name: r.item_name,
                  category: r.category,
                  qty: r.qty,
                  price: r.price,
                  amount: r.amount
                })),
                additionalCharges,
                subTotal: subtotal,
                discount: discountAmount,
                total: grandTotal,
                advance: advanceAmount,
                balance: balanceDue,
                coinsRedeemed: coinsToRedeem,
                paymentInfo: vendorPayment ? {
                  upiId: vendorPayment.upi_id,
                  qrCodeUrl: vendorPayment.qr_code_url,
                  qrCodeText: vendorPayment.qr_code_text,
                  accountHolderName: vendorPayment.account_holder_name,
                } : null,
              }} />
            </div>
          </div>
        )}

        {/* Quick Wallet Topup Modal */}
        {isWalletTopupOpen && selectedCustomer && (
          <div className="fixed inset-0 z-[300] flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={() => setIsWalletTopupOpen(false)} />
            <div className="relative w-full max-w-sm bg-white rounded-3xl shadow-2xl p-6 overflow-hidden animate-slide-up flex flex-col text-left">
              <div className="flex justify-between items-center mb-4">
                <h3 className="text-base font-black text-slate-900 uppercase tracking-tight flex items-center gap-2">
                  👛 Add Money to Wallet
                </h3>
                <button onClick={() => setIsWalletTopupOpen(false)} className="p-1.5 bg-slate-50 hover:bg-slate-100 rounded-full text-slate-400"><X size={18} /></button>
              </div>
              <form onSubmit={handleWalletTopupSubmit} className="space-y-4">
                <div className="p-3 bg-indigo-50/50 border border-indigo-100 rounded-2xl">
                  <span className="text-[10px] font-bold text-indigo-700 uppercase tracking-wider block">Customer</span>
                  <span className="text-xs font-black text-slate-900">{selectedCustomer.name} ({selectedCustomer.mobile})</span>
                  <span className="text-[10px] font-bold text-slate-500 block mt-1">Current Wallet: ₹{(selectedCustomer.wallet_balance || 0).toLocaleString()}</span>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block ml-1">
                    Topup Amount (₹)
                  </label>
                  <input
                    required
                    type="number"
                    min="1"
                    className="w-full h-12 px-4 bg-slate-50 border border-slate-200 rounded-xl text-base font-bold outline-none focus:bg-white focus:ring-2 focus:ring-indigo-500"
                    placeholder="E.g. 500"
                    value={walletTopupAmount || ''}
                    onChange={(e) => setWalletTopupAmount(Math.max(0, parseInt(e.target.value) || 0))}
                  />
                </div>

                {/* Quick Buttons */}
                <div className="flex gap-2">
                  {[100, 200, 500, 1000].map(val => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setWalletTopupAmount(val)}
                      className="flex-1 py-1.5 bg-slate-100 hover:bg-indigo-50 hover:text-indigo-700 text-slate-700 text-xs font-black rounded-lg transition-colors"
                    >
                      +₹{val}
                    </button>
                  ))}
                </div>

                <div className="flex gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setIsWalletTopupOpen(false)}
                    className="flex-1 h-11 bg-slate-100 text-slate-600 rounded-xl font-bold text-xs"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={addingWalletTopup}
                    className="flex-1 h-11 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-black text-xs uppercase tracking-wider shadow-md shadow-indigo-600/20 active:scale-95 transition-all disabled:opacity-50"
                  >
                    {addingWalletTopup ? 'Saving...' : 'Add to Wallet'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
