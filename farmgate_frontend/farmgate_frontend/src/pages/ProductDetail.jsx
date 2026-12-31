import { useState, useEffect, useRef } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { productsAPI, resolveMediaUrl } from '../api';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import { Leaf, MapPin, Minus, Plus, ShoppingCart, Package, BadgeCheck, ImagePlus, Bell } from 'lucide-react';
import toast from 'react-hot-toast';

export default function ProductDetail() {
  const { id } = useParams();
  const [product, setProduct] = useState(null);
  const [qty, setQty] = useState(1);
  const [loadedProductId, setLoadedProductId] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const [reviewForm, setReviewForm] = useState({ rating: 5, comment: '' });
  const [reviewPhoto, setReviewPhoto] = useState(null);
  const [selectedImage, setSelectedImage] = useState(0);
  const [submittingReview, setSubmittingReview] = useState(false);
  const [restockAlertActive, setRestockAlertActive] = useState(false);
  const [restockAlertAvailable, setRestockAlertAvailable] = useState(null);
  const [restockAlertLoading, setRestockAlertLoading] = useState(false);
  const reviewPhotoInput = useRef(null);
  const { addToCart } = useCart();
  const { user } = useAuth();
  const navigate = useNavigate();
  const loading = loadedProductId !== id;

  useEffect(() => {
    let active = true;
    productsAPI.detail(id)
      .then(res => {
        if (!active) return;
        setProduct(res.data);
        setLoadError(false);
        setLoadedProductId(id);
        setSelectedImage(0);
        setQty(res.data.min_order_qty || 1);
        const stored = JSON.parse(localStorage.getItem('recentlyViewed') || '[]');
        const next = [res.data.id, ...stored.filter(item => item !== res.data.id)].slice(0, 8);
        localStorage.setItem('recentlyViewed', JSON.stringify(next));
      })
      .catch(() => {
        if (active) {
          setProduct(null);
          setLoadError(true);
          setLoadedProductId(id);
        }
      })
    return () => { active = false; };
  }, [id]);

  useEffect(() => {
    if (!user || user.role !== 'customer' || product?.stock > 0) return;
    productsAPI.getRestockAlert(id)
      .then(res => {
        setRestockAlertActive(res.data.subscribed);
        setRestockAlertAvailable(res.data.available);
      })
      .catch(() => {
        setRestockAlertActive(false);
        setRestockAlertAvailable(false);
      });
  }, [id, product?.stock, user]);

  // Auto-scroll when navigating from AI assistant
  useEffect(() => {
    if (!loading && sessionStorage.getItem('scrollFromAI')) {
      sessionStorage.removeItem('scrollFromAI');
      setTimeout(() => {
        window.scrollTo({ top: document.body.scrollHeight * 0.4, behavior: 'smooth' });
      }, 100);
    }
  }, [loading]);

  const handleAddToCart = () => {
    if (!user) { navigate('/login'); return; }
    addToCart(product, qty);
    toast.success(`${qty} ${product.unit} of ${product.name} added to cart! 🥭`);
  };

  const handleReview = async (e) => {
    e.preventDefault();
    if (!user) { navigate('/login'); return; }
    setSubmittingReview(true);
    try {
      const payload = new FormData();
      payload.append('rating', String(reviewForm.rating));
      payload.append('comment', reviewForm.comment);
      if (reviewPhoto) payload.append('photo', reviewPhoto);
      await productsAPI.addReview(id, payload);
      toast.success('Review submitted!');
      const res = await productsAPI.detail(id);
      setProduct(res.data);
      setReviewForm({ rating: 5, comment: '' });
      setReviewPhoto(null);
      if (reviewPhotoInput.current) reviewPhotoInput.current.value = '';
    } catch (err) {
      toast.error(err.response?.data?.error || err.response?.data?.detail || 'Failed to submit review');
    } finally { setSubmittingReview(false); }
  };

  const handleRestockAlert = async () => {
    if (!user) { navigate('/login'); return; }
    setRestockAlertLoading(true);
    try {
      if (restockAlertActive) {
        await productsAPI.removeRestockAlert(id);
        setRestockAlertActive(false);
        toast.success('Restock alert removed.');
      } else {
        await productsAPI.createRestockAlert(id);
        setRestockAlertActive(true);
        toast.success('We will email you when this mango is back in stock.');
      }
    } catch (err) {
      toast.error(err.response?.data?.error || 'Could not update your restock alert.');
    } finally {
      setRestockAlertLoading(false);
    }
  };

  const handleReviewPhoto = event => {
    const file = event.target.files?.[0];
    if (file && (!file.type.startsWith('image/') || file.size > 5 * 1024 * 1024)) {
      toast.error('Choose an image no larger than 5 MB');
      event.target.value = '';
      return;
    }
    setReviewPhoto(file || null);
  };

  if (loading) return <div className="spinner" style={{ marginTop: '4rem' }} />;
  if (!product) {
    return (
      <div className="container section">
        <p>{loadError ? 'Could not load this product. Please try again.' : 'Product not found.'}</p>
        <Link to="/products" className="btn btn-primary">Browse products</Link>
      </div>
    );
  }

  const imageUrl = resolveMediaUrl(product.image);
  const galleryImages = [imageUrl, ...(product.gallery || []).map(resolveMediaUrl)].filter(Boolean);
  const selectedProductImage = galleryImages[selectedImage];
  const isPickle = product.product_type === 'mango_pickle';
  const varietyName = {
    alphonso: 'Alphonso',
    kesar: 'Kesar',
    dasheri: 'Dasheri',
    langra: 'Langra',
    totapuri: 'Totapuri',
    other: 'Other',
  }[product.category] || 'Other';
  const tasteNotes = {
    alphonso: 'Aromatic and rich, with a smooth, sweet finish.',
    kesar: 'Fragrant and sweet, commonly enjoyed ripe or in desserts.',
    dasheri: 'Juicy and sweet, with a soft ripe texture.',
    langra: 'A distinctive sweet-tart flavor and juicy flesh.',
    totapuri: 'Bright and tangy, often chosen for savory dishes and drinks.',
    other: 'Taste and texture vary by farm and harvest; ask the grower for details.',
  }[product.category] || 'Ask the grower about this harvest’s taste and texture.';

  return (
    <div className={`container section product-detail-page${product.stock > 0 ? ' has-sticky-buy' : ''}`}>
      <div className="breadcrumb">
        <Link to="/">Home</Link> / <Link to="/products">Shop</Link> / {product.name}
      </div>

      <div className="product-detail-grid">
        {/* Image */}
        <div>
          <div className="product-image-card">
            {selectedProductImage
              ? <img src={selectedProductImage} alt={`${product.name} photo ${selectedImage + 1}`} />
              : isPickle ? '🫙' : '🥭'
            }
          </div>
          {galleryImages.length > 1 && (
            <div className="product-gallery-thumbnails" aria-label="Product photos">
              {galleryImages.map((image, index) => (
                <button
                  type="button"
                  key={image}
                  className={`product-gallery-thumbnail${selectedImage === index ? ' active' : ''}`}
                  onClick={() => setSelectedImage(index)}
                  aria-label={`View product photo ${index + 1}`}
                  aria-pressed={selectedImage === index}
                >
                  <img src={image} alt="" loading="lazy" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Details */}
        <div>
          <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.8rem', flexWrap: 'wrap' }}>
            {product.is_organic && <span className="badge badge-green" title="Organic status is provided by the farmer"><Leaf size={10} /> Farmer-listed organic</span>}
            <span className="badge badge-amber">{isPickle ? 'Mango pickle' : 'Fresh mango'}</span>
            {!isPickle && <span className="badge badge-amber">{varietyName}</span>}
            {product.stock > 0 ? <span className="badge" style={{ background: '#d1fae5', color: '#065f46' }}>In Stock</span> : <span className="badge badge-red">Out of Stock</span>}
          </div>
          <h1 className="display-font" style={{ fontSize: '2.2rem', marginBottom: '0.5rem' }}>{product.name}</h1>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem', color: '#6b7280', fontSize: '0.9rem' }}>
            <MapPin size={14} />
            <span>by <Link to={`/farmers/${product.farmer}`} className="product-farmer-link"><strong>{product.farmer_name}</strong></Link> · {product.farmer_village}</span>
          </div>

          {product.avg_rating && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem' }}>
              <span className="stars" style={{ fontSize: '1.1rem' }}>{'★'.repeat(Math.round(product.avg_rating))}</span>
              <span style={{ fontWeight: 600 }}>{product.avg_rating}</span>
              <span style={{ color: '#6b7280' }}>({product.reviews.length} reviews)</span>
            </div>
          )}

          <div style={{ fontSize: '2.5rem', fontWeight: 800, color: '#2d6a4f', marginBottom: '0.3rem' }}>₹{product.price_per_unit}</div>
          <div style={{ color: '#6b7280', marginBottom: '1.5rem' }}>per {product.unit} · Min order: {product.min_order_qty} {product.unit}</div>

          <p style={{ color: '#374151', lineHeight: 1.7, marginBottom: '1.5rem' }}>{product.description}</p>

          {!isPickle && (
            <div className="product-taste-guide">
              <span className="product-taste-eyebrow">Taste &amp; texture</span>
              <p>{tasteNotes}</p>
            </div>
          )}

          {product.harvest_date && (
            <div style={{ background: '#f0fdf4', padding: '0.8rem 1rem', borderRadius: '10px', marginBottom: '1.5rem', fontSize: '0.9rem', color: '#166534' }}>
              <Package size={14} style={{ display: 'inline', marginRight: '0.4rem' }} />
              Harvested: {new Date(product.harvest_date).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}
            </div>
          )}

          {/* Qty picker */}
          {product.stock > 0 && (
            <div className="product-detail-actions" style={{ marginBottom: '1.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', border: '2px solid #e5e7eb', borderRadius: '50px', overflow: 'hidden' }}>
                <button onClick={() => setQty(q => Math.max(product.min_order_qty, q - 1))} style={{ padding: '0.6rem 1rem', border: 'none', background: 'none', cursor: 'pointer', fontSize: '1.2rem' }}><Minus size={16} /></button>
                <span style={{ padding: '0 1rem', fontWeight: 700, fontSize: '1.1rem' }}>{qty}</span>
                <button onClick={() => setQty(q => Math.min(product.stock, q + 1))} style={{ padding: '0.6rem 1rem', border: 'none', background: 'none', cursor: 'pointer' }}><Plus size={16} /></button>
              </div>
              <span style={{ color: '#6b7280', fontSize: '0.9rem' }}>{product.unit} · ₹{(qty * parseFloat(product.price_per_unit)).toFixed(0)} total</span>
            </div>
          )}

          {product.stock > 0 ? (
            <button className="btn btn-primary product-add-button" onClick={handleAddToCart}>
              <ShoppingCart size={18} /> Add to Cart
            </button>
          ) : (
            <div className="product-out-of-stock">
              <span>This harvest is currently unavailable.</span>
              {user?.role === 'customer' && restockAlertAvailable && (
                <button type="button" className="btn btn-secondary" onClick={handleRestockAlert} disabled={restockAlertLoading}>
                  <Bell size={16} /> {restockAlertLoading ? 'Saving...' : restockAlertActive ? 'Remove restock alert' : 'Email me when available'}
                </button>
              )}
              {user?.role === 'customer' && restockAlertAvailable === false && <small>Restock email alerts are unavailable until an email address and email delivery are configured.</small>}
            </div>
          )}
        </div>
      </div>

      {/* Reviews */}
      <div style={{ marginTop: '3rem' }}>
        <h3 className="display-font" style={{ fontSize: '1.5rem', marginBottom: '1.5rem' }}>Customer Reviews</h3>
        {user?.role === 'customer' && product.can_review && (
          <div className="card" style={{ marginBottom: '2rem' }}>
            <div className="card-body">
              <h4 style={{ marginBottom: '1rem' }}>Write a Review</h4>
              <form onSubmit={handleReview}>
                <div className="form-group">
                  <label className="form-label">Rating</label>
                  <div style={{ display: 'flex', gap: '0.5rem' }}>
                    {[1,2,3,4,5].map(s => (
                      <button key={s} type="button" onClick={() => setReviewForm({...reviewForm, rating: s})} aria-label={`${s} star${s === 1 ? '' : 's'}`} aria-pressed={reviewForm.rating === s}
                        style={{ fontSize: '1.5rem', background: 'none', border: 'none', cursor: 'pointer', opacity: s <= reviewForm.rating ? 1 : 0.3 }}>★</button>
                    ))}
                  </div>
                </div>
                <div className="form-group">
                  <label className="form-label">Comment</label>
                  <textarea className="form-control" rows={3} value={reviewForm.comment} onChange={e => setReviewForm({...reviewForm, comment: e.target.value})} placeholder="Share your experience..." required />
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="review-photo">Add a photo (optional)</label>
                  <div className="review-photo-control">
                    <input ref={reviewPhotoInput} id="review-photo" type="file" accept="image/*" onChange={handleReviewPhoto} />
                    {reviewPhoto && <span>{reviewPhoto.name}</span>}
                    <ImagePlus size={18} aria-hidden="true" />
                  </div>
                </div>
                <button className="btn btn-primary btn-sm" disabled={submittingReview}>Submit Review</button>
              </form>
            </div>
          </div>
        )}
        {user?.role === 'customer' && !product.can_review && (
          <p className="review-eligibility-note">Reviews are available after an order containing this mango has been delivered.</p>
        )}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {product.reviews.length === 0 ? (
            <div className="empty-state"><div className="empty-state-icon">⭐</div><p>No reviews yet. Be the first!</p></div>
          ) : product.reviews.map(r => (
            <div key={r.id} style={{ background: 'white', padding: '1.2rem', borderRadius: '12px', boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                <strong>{r.customer_name}{r.verified_purchase && <span className="verified-review-badge"><BadgeCheck size={14} /> Verified purchase</span>}</strong>
                <span className="stars">{'★'.repeat(r.rating)}</span>
              </div>
              <p style={{ color: '#374151', fontSize: '0.95rem' }}>{r.comment}</p>
              {r.photo && <img className="review-photo" src={resolveMediaUrl(r.photo)} alt={`Customer photo for ${product.name}`} loading="lazy" />}
              <div style={{ fontSize: '0.8rem', color: '#9ca3af', marginTop: '0.5rem' }}>{new Date(r.created_at).toLocaleDateString('en-IN')}</div>
            </div>
          ))}
        </div>
      </div>

      {product.stock > 0 && (
        <div className="product-sticky-buy">
          <div><strong>₹{product.price_per_unit}</strong><span> / {product.unit}</span></div>
          <button type="button" className="btn btn-primary" onClick={handleAddToCart}>
            <ShoppingCart size={17} /> Add to Cart
          </button>
        </div>
      )}
    </div>
  );
}
