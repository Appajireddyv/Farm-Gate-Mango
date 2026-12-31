import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { authAPI, ordersAPI, resolveMediaUrl } from '../api';
import { Trash2, Minus, Plus, ShoppingBag } from 'lucide-react';
import toast from 'react-hot-toast';

export default function Cart() {
  const { cart, updateQty, removeFromCart, clearCart, total } = useCart();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [showCheckout, setShowCheckout] = useState(false);
  const [form, setForm] = useState({ delivery_address: '', delivery_pincode: '', payment_method: 'cod', notes: '' });
  const [placing, setPlacing] = useState(false);
  const [deliveryCheck, setDeliveryCheck] = useState(null);
  const [checkingDelivery, setCheckingDelivery] = useState(false);
  const [deliveryError, setDeliveryError] = useState('');
  const farmerIds = [...new Set(cart.map(i => i.product.farmer))];
  const farmerId = farmerIds.length === 1 ? farmerIds[0] : null;
  const currentDelivery = deliveryCheck?.pincode === form.delivery_pincode ? deliveryCheck : null;
  const deliveryFee = currentDelivery?.available ? Number(currentDelivery.delivery_fee) : 0;

  // Auto-scroll when navigating from AI assistant
  useEffect(() => {
    if (sessionStorage.getItem('scrollFromAI')) {
      sessionStorage.removeItem('scrollFromAI');
      setTimeout(() => {
        window.scrollTo({ top: document.body.scrollHeight * 0.4, behavior: 'smooth' });
      }, 100);
    }
  }, []);

  if (cart.length === 0) return (
    <div className="container section">
      <div className="empty-state">
        <div className="empty-state-icon">🛒</div>
        <h3 style={{ marginBottom: '0.5rem' }}>Your cart is empty</h3>
        <p style={{ marginBottom: '1.5rem', color: '#6b7280' }}>Add fresh mangoes or mango pickles to your cart.</p>
        <Link to="/products" className="btn btn-primary">Browse Mangoes 🥭</Link>
      </div>
    </div>
  );

  const handleOrder = async (e) => {
    e.preventDefault();
    if (!user) { navigate('/login'); return; }
    if (!currentDelivery?.available) {
      setDeliveryError('Check delivery availability for this PIN before placing your order.');
      return;
    }
    setPlacing(true);
    try {
      const items = cart.map(i => ({ product_id: i.product.id, quantity: i.qty }));
      const res = await ordersAPI.place({ ...form, items });
      clearCart();
      toast.success('Order placed successfully! 🎉');
      navigate(`/orders/${res.data.id}`);
    } catch (err) {
      const data = err.response?.data;
      const message = data?.error || data?.delivery_pincode?.[0] || 'Failed to place order';
      toast.error(message);
    } finally { setPlacing(false); }
  };

  const handleCheckDelivery = async () => {
    if (!/^[1-9]\d{5}$/.test(form.delivery_pincode)) {
      setDeliveryError('Enter a valid six-digit Indian PIN code.');
      setDeliveryCheck(null);
      return;
    }
    if (!farmerId) {
      setDeliveryError('Your cart must contain products from one farmer.');
      return;
    }
    setCheckingDelivery(true);
    setDeliveryError('');
    try {
      const response = await authAPI.checkFarmerDelivery(farmerId, form.delivery_pincode);
      setDeliveryCheck({ pincode: form.delivery_pincode, ...response.data });
    } catch (error) {
      setDeliveryCheck(null);
      setDeliveryError(
        error.response?.data?.pincode?.[0] || 'Could not check delivery coverage. Please try again.',
      );
    } finally {
      setCheckingDelivery(false);
    }
  };

  // Check if all from same farmer
  const multifarmer = farmerIds.length > 1;

  return (
    <div className="container section">
      <h1 className="page-title">Your Cart</h1>
      <p className="page-subtitle">{cart.length} item(s)</p>

      {multifarmer && (
        <div style={{ background: '#fef3c7', border: '1px solid #f59e0b', padding: '0.8rem 1rem', borderRadius: '10px', marginBottom: '1.5rem', fontSize: '0.9rem', color: '#92400e' }}>
          ⚠️ Items from multiple farmers detected. Please order from one farmer at a time.
        </div>
      )}

      <div className="cart-layout">
        {/* Cart items */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {cart.map(({ product, qty }) => {
            const imageUrl = resolveMediaUrl(product.image);
            return (
            <div key={product.id} className="card">
              <div className="card-body" style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
                <div className="cart-item-img">
                  {imageUrl
                    ? <img src={imageUrl} alt={product.name} loading="lazy" />
                    : <span>🥭</span>
                  }
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 700, fontSize: '1.05rem' }}>{product.name}</div>
                  <div style={{ color: '#6b7280', fontSize: '0.85rem' }}>{product.farmer_name} · ₹{product.price_per_unit}/{product.unit}</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem', marginTop: '0.6rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', border: '1px solid #e5e7eb', borderRadius: '50px' }}>
                      <button onClick={() => updateQty(product.id, qty - 1)} style={{ padding: '0.3rem 0.7rem', border: 'none', background: 'none', cursor: 'pointer' }}><Minus size={14} /></button>
                      <span style={{ padding: '0 0.6rem', fontWeight: 700 }}>{qty}</span>
                      <button onClick={() => updateQty(product.id, qty + 1)} style={{ padding: '0.3rem 0.7rem', border: 'none', background: 'none', cursor: 'pointer' }}><Plus size={14} /></button>
                    </div>
                    <span style={{ fontWeight: 700, color: '#2d6a4f' }}>₹{(qty * parseFloat(product.price_per_unit)).toFixed(0)}</span>
                  </div>
                </div>
                <button onClick={() => removeFromCart(product.id)} className="btn btn-danger btn-sm"><Trash2 size={14} /></button>
              </div>
            </div>
            );
          })}
        </div>

        {/* Summary */}
        <div className="card cart-summary">
          <div className="card-body">
            <h3 style={{ marginBottom: '1.2rem', fontWeight: 700 }}>Order Summary</h3>
            {cart.map(({ product, qty }) => (
              <div key={product.id} style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.6rem', fontSize: '0.9rem' }}>
                <span>{product.name} × {qty}</span>
                <span>₹{(qty * parseFloat(product.price_per_unit)).toFixed(0)}</span>
              </div>
            ))}
            <hr className="divider" />
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.5rem', fontSize: '0.9rem', color: '#6b7280' }}>
              <span>Delivery</span><span style={{ color: '#6b7280', fontWeight: 600 }}>Check PIN at checkout</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: '1.2rem', marginBottom: '1.5rem' }}>
              <span>Total</span><span style={{ color: '#2d6a4f' }}>₹{total.toFixed(0)}</span>
            </div>
            {!multifarmer && (
              <button className="btn btn-primary" style={{ width: '100%', padding: '0.85rem' }} onClick={() => setShowCheckout(true)}>
                <ShoppingBag size={16} /> Proceed to Checkout
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Checkout modal */}
      {showCheckout && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 200, padding: '1rem' }}>
          <div style={{ background: 'white', borderRadius: '20px', padding: '2rem', width: '100%', maxWidth: '480px', maxHeight: '90vh', overflowY: 'auto' }}>
            <h3 className="display-font" style={{ fontSize: '1.5rem', marginBottom: '1.5rem' }}>Complete Your Order</h3>
            <form onSubmit={handleOrder}>
              <div className="form-group">
                <label className="form-label">Delivery Address</label>
                <textarea className="form-control" rows={3} value={form.delivery_address} onChange={e => setForm({...form, delivery_address: e.target.value})} placeholder="Full address, landmark..." required />
              </div>
              <div className="form-group">
                <label className="form-label">Pincode</label>
                <input className="form-control" inputMode="numeric" pattern="[1-9][0-9]{5}" value={form.delivery_pincode} onChange={e => setForm({...form, delivery_pincode: e.target.value.replace(/\D/g, '').slice(0, 6)})} placeholder="600001" required maxLength={6} />
                <button type="button" className="btn btn-secondary btn-sm" style={{ marginTop: '0.6rem' }} onClick={handleCheckDelivery} disabled={checkingDelivery}>
                  {checkingDelivery ? 'Checking...' : 'Check delivery availability'}
                </button>
                {currentDelivery && (
                  <small className="checkout-note" role="status">
                    {currentDelivery.available
                      ? `Delivery available · ${deliveryFee > 0 ? `₹${deliveryFee.toFixed(2)} fee` : 'Free delivery'} · Estimated within ${currentDelivery.estimated_delivery_days} day(s).`
                      : currentDelivery.configured
                        ? 'This farmer does not deliver to this PIN code.'
                        : 'This farmer has not configured delivery coverage yet.'}
                  </small>
                )}
                {deliveryError && <small className="checkout-note" role="alert">{deliveryError}</small>}
              </div>
              <div className="form-group">
                <label className="form-label">Payment method</label>
                <div className="checkout-payment-option"><span aria-hidden="true">💵</span><strong>Cash on Delivery</strong><span>Currently available</span></div>
              </div>
              <div className="form-group">
                <label className="form-label">Notes (optional)</label>
                <input className="form-control" value={form.notes} onChange={e => setForm({...form, notes: e.target.value})} placeholder="Delivery instructions..." />
              </div>
              <div style={{ background: '#f0fdf4', padding: '1rem', borderRadius: '10px', marginBottom: '1.5rem', fontSize: '0.9rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Products</span><strong>₹{total.toFixed(2)}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '0.4rem' }}>
                  <span>Delivery</span>
                  <strong>{currentDelivery?.available ? (deliveryFee ? `₹${deliveryFee.toFixed(2)}` : 'Free') : 'Check PIN'}</strong>
                </div>
                <hr className="divider" />
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <strong>Total</strong><strong>₹{(total + deliveryFee).toFixed(2)}</strong>
                </div>
                {currentDelivery?.available && (
                  <span className="checkout-note">Estimated delivery: within {currentDelivery.estimated_delivery_days} day(s).</span>
                )}
              </div>
              <div style={{ display: 'flex', gap: '1rem' }}>
                <button type="button" className="btn btn-secondary" style={{ flex: 1 }} onClick={() => setShowCheckout(false)}>Back</button>
                <button className="btn btn-primary" style={{ flex: 2 }} disabled={placing || !currentDelivery?.available}>{placing ? 'Placing...' : '🎉 Place Order'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
