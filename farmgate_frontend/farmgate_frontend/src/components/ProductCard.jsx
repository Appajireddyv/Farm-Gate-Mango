import { Link } from 'react-router-dom';
import { Heart, Leaf, MapPin } from 'lucide-react';
import { resolveMediaUrl } from '../api';
import useWishlist from '../context/useWishlist';

export default function ProductCard({ product }) {
  const { toggle, isSaved } = useWishlist();
  const emoji = { alphonso: '🥭', kesar: '🍊', dasheri: '🥭', langra: '🥭', totapuri: '🍋', other: '🥭' };
  const varietyName = { alphonso: 'Alphonso', kesar: 'Kesar', dasheri: 'Dasheri', langra: 'Langra', totapuri: 'Totapuri', other: 'Other' };
  const isPickle = product.product_type === 'mango_pickle';
  const imageUrl = resolveMediaUrl(product.image);
  return (
    <article className="product-card">
      <div className="product-card-media">
        <Link to={`/products/${product.id}`} className="product-card-image-link" aria-label={`View ${product.name}`}>
        <div className="product-card-img">
          {imageUrl
            ? <img src={imageUrl} alt={product.name} loading="lazy" />
            : <span>{isPickle ? '🫙' : emoji[product.category] || '🥭'}</span>
          }
        </div>
        </Link>
        <button
        type="button"
        className={`wishlist-toggle${isSaved(product.id) ? ' saved' : ''}`}
        onClick={() => toggle(product.id)}
        aria-label={isSaved(product.id) ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`}
        aria-pressed={isSaved(product.id)}
        >
        <Heart size={18} fill={isSaved(product.id) ? 'currentColor' : 'none'} />
        </button>
      </div>
      <div className="product-card-body">
        <div style={{ display: 'flex', gap: '0.4rem', marginBottom: '0.5rem', flexWrap: 'wrap' }}>
        {product.is_organic && <span className="badge badge-green" title="Organic status is provided by the farmer"><Leaf size={10} /> Farmer-listed organic</span>}
        <span className="badge badge-amber">{isPickle ? 'Mango pickle' : 'Fresh mango'}</span>
        {!isPickle && <span className="badge badge-amber">{varietyName[product.category] || 'Other'}</span>}
        </div>
        <Link to={`/products/${product.id}`} className="product-card-title">{product.name}</Link>
        <Link to={`/farmers/${product.farmer}`} className="product-card-farmer">
        <MapPin size={12} /> {product.farmer_name} · {product.farmer_village || 'Farm Fresh'}
        </Link>
        {product.avg_rating && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', marginBottom: '0.5rem' }}>
          <span className="stars">{'★'.repeat(Math.round(product.avg_rating))}</span>
          <span style={{ fontSize: '0.8rem', color: '#6b7280' }}>({product.avg_rating})</span>
        </div>
        )}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.5rem' }}>
        <div>
          <span className="product-card-price">₹{product.price_per_unit}</span>
          <span className="product-card-unit"> / {product.unit}</span>
        </div>
        <span style={{ fontSize: '0.8rem', color: product.stock > 0 ? '#16a34a' : '#dc2626', fontWeight: 600 }}>
          {product.stock > 0 ? `${product.stock} ${product.unit} left` : 'Out of stock'}
        </span>
        </div>
      </div>
    </article>
  );
}
