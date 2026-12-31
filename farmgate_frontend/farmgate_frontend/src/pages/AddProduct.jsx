import { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { productsAPI, resolveMediaUrl } from '../api';
import { ImagePlus, RotateCcw, Upload } from 'lucide-react';
import toast from 'react-hot-toast';

const FRESH_MANGO_UNITS = [
  ['kg', 'Kilogram (kg)'],
  ['box', 'Box'],
  ['dozen', 'Dozen'],
  ['piece', 'Piece'],
];
const PICKLE_UNITS = [
  ['jar', 'Jar'],
  ['pack', 'Pack'],
];

export default function AddProduct() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', product_type: 'fresh_mango', category: 'alphonso', description: '', price_per_unit: '', unit: 'kg', stock: '', min_order_qty: 1, is_organic: false, harvest_date: '', is_available: true });
  const [loading, setLoading] = useState(false);
  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState('');
  const [originalImage, setOriginalImage] = useState('');
  const [additionalImages, setAdditionalImages] = useState([]);
  const [additionalImagePreviews, setAdditionalImagePreviews] = useState([]);
  const [existingGallery, setExistingGallery] = useState([]);

  useEffect(() => () => {
    additionalImagePreviews.forEach(preview => URL.revokeObjectURL(preview));
  }, [additionalImagePreviews]);

  useEffect(() => {
    if (isEdit) {
      productsAPI.detail(id).then(res => {
        const p = res.data;
        setForm({ name: p.name, product_type: p.product_type, category: p.category, description: p.description, price_per_unit: p.price_per_unit, unit: p.unit, stock: p.stock, min_order_qty: p.min_order_qty, is_organic: p.is_organic, harvest_date: p.harvest_date || '', is_available: p.is_available });
        const currentImage = resolveMediaUrl(p.image) || '';
        setOriginalImage(currentImage);
        setImagePreview(currentImage);
        setExistingGallery(p.gallery || []);
      });
    }
  }, [id, isEdit]);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const changeProductType = event => {
    const productType = event.target.value;
    setForm(current => ({
      ...current,
      product_type: productType,
      category: productType === 'fresh_mango' ? (current.category || 'alphonso') : '',
      unit: productType === 'mango_pickle'
        ? (['jar', 'pack'].includes(current.unit) ? current.unit : 'jar')
        : (['kg', 'box', 'dozen', 'piece'].includes(current.unit) ? current.unit : 'kg'),
      harvest_date: productType === 'mango_pickle' ? '' : current.harvest_date,
    }));
  };

  const selectImage = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Choose an image file');
      e.target.value = '';
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error('Image must be 5 MB or smaller');
      e.target.value = '';
      return;
    }
    setImageFile(file);
    const reader = new FileReader();
    reader.onload = () => setImagePreview(String(reader.result));
    reader.readAsDataURL(file);
  };

  const undoImageChange = () => {
    setImageFile(null);
    setImagePreview(originalImage);
  };

  const selectAdditionalImages = (event) => {
    const files = Array.from(event.target.files || []);
    const combinedFiles = [...additionalImages, ...files];
    if (existingGallery.length + combinedFiles.length > 5) {
      toast.error(`This product can have up to ${5 - existingGallery.length} more gallery photos`);
      event.target.value = '';
      return;
    }
    if (combinedFiles.some(file => !file.type.startsWith('image/') || file.size > 5 * 1024 * 1024)) {
      toast.error('Each additional photo must be an image no larger than 5 MB');
      event.target.value = '';
      return;
    }
    setAdditionalImages(combinedFiles);
    setAdditionalImagePreviews(combinedFiles.map(file => URL.createObjectURL(file)));
  };

  const handle = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const data = new FormData();
      Object.entries(form).forEach(([key, value]) => data.append(key, value));
      if (imageFile) data.append('image', imageFile);
      additionalImages.forEach(file => data.append('additional_images', file));
      if (isEdit) {
        await productsAPI.update(id, data);
        toast.success('Product updated!');
      } else {
        await productsAPI.create(data);
        toast.success('Product listed!');
      }
      navigate('/farmer/dashboard');
    } catch (err) {
      toast.error(err.response?.data ? Object.values(err.response.data).flat().join(' ') : 'Failed to save product');
    } finally { setLoading(false); }
  };

  return (
    <div className="container section" style={{ maxWidth: '640px' }}>
      <h1 className="page-title">{isEdit ? 'Edit Product' : 'List New Product'}</h1>
      <p className="page-subtitle">{isEdit ? 'Update your product details' : 'Add fresh mangoes or mango pickles to your store'}</p>

      <div className="card">
        <div className="card-body">
          <form onSubmit={handle}>
            <div className="form-group">
              <label className="form-label">Product type *</label>
              <select className="form-select" value={form.product_type} onChange={changeProductType}>
                <option value="fresh_mango">Fresh mangoes</option>
                <option value="mango_pickle">Mango pickles</option>
              </select>
            </div>
            <div className="form-grid-2">
              <div className="form-group">
                <label className="form-label">Product Name *</label>
                <input className="form-control" value={form.name} onChange={set('name')} placeholder={form.product_type === 'mango_pickle' ? 'e.g. Homemade spicy mango pickle' : 'e.g. Alphonso Mangoes Premium'} required />
              </div>
              <div className="form-group">
                <label className="form-label">Unit *</label>
                <select className="form-select" value={form.unit} onChange={set('unit')}>
                  {(form.product_type === 'mango_pickle' ? PICKLE_UNITS : FRESH_MANGO_UNITS).map(([v,l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </div>
            </div>
            {form.product_type === 'fresh_mango' && (
              <div className="form-group">
                <label className="form-label">Mango variety *</label>
                <select className="form-select" value={form.category} onChange={set('category')} required>
                  {[['alphonso','Alphonso'],['kesar','Kesar'],['dasheri','Dasheri'],['langra','Langra'],['totapuri','Totapuri'],['other','Other']].map(([value,label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </div>
            )}
            <div className="form-grid-3">
              <div className="form-group">
                <label className="form-label">Price (₹) *</label>
                <input className="form-control" type="number" value={form.price_per_unit} onChange={set('price_per_unit')} placeholder="450" required min={1} />
              </div>
              <div className="form-group">
                <label className="form-label">Stock *</label>
                <input className="form-control" type="number" value={form.stock} onChange={set('stock')} placeholder="100" required min={0} />
              </div>
              <div className="form-group">
                <label className="form-label">Min Order</label>
                <input className="form-control" type="number" value={form.min_order_qty} onChange={set('min_order_qty')} placeholder="1" min={1} />
              </div>
            </div>
            <div className="form-group">
              <label className="form-label">{form.product_type === 'mango_pickle' ? 'Description and ingredients *' : 'Description *'}</label>
              <textarea className="form-control" rows={4} value={form.description} onChange={set('description')} placeholder={form.product_type === 'mango_pickle' ? 'Describe the pickle; include ingredients, net quantity, storage, and best-before information where applicable.' : 'Describe your mangoes — origin, taste, quality...'} required />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="product-image">Product Image</label>
              <input
                id="product-image"
                type="file"
                accept="image/*"
                onChange={selectImage}
                hidden
              />
              {imagePreview ? (
                <div className="product-image-upload-preview">
                  <img src={imagePreview} alt="Product preview" />
                  <div className="product-image-upload-actions">
                    <label className="btn btn-secondary btn-sm" htmlFor="product-image">
                      <Upload size={15} /> Change image
                    </label>
                    {imageFile && <button type="button" className="btn btn-secondary btn-sm" onClick={undoImageChange}>
                      <RotateCcw size={15} /> Undo change
                    </button>}
                  </div>
                </div>
              ) : (
                <label className="product-image-upload" htmlFor="product-image">
                  <ImagePlus size={30} />
                  <strong>Add a product photo</strong>
                  <span>Choose an image up to 5 MB</span>
                  <span className="btn btn-secondary btn-sm"><Upload size={15} /> Choose image</span>
                </label>
              )}
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="product-gallery">More product photos (optional)</label>
              <input
                id="product-gallery"
                className="form-control"
                type="file"
                accept="image/*"
                multiple
                disabled={existingGallery.length + additionalImages.length >= 5}
                onChange={selectAdditionalImages}
              />
              <small className="checkout-note">Add up to 5 gallery photos total, no larger than 5 MB each. Existing gallery photos are kept.</small>
              {(existingGallery.length > 0 || additionalImagePreviews.length > 0) && (
                <div className="product-upload-gallery">
                  {[...existingGallery, ...additionalImagePreviews].map((image, index) => (
                    <img key={`${image}-${index}`} src={image.startsWith('blob:') ? image : resolveMediaUrl(image)} alt={`Product gallery preview ${index + 1}`} />
                  ))}
                </div>
              )}
            </div>
            {form.product_type === 'fresh_mango' && (
              <div className="form-group">
                <label className="form-label">Harvest Date</label>
                <input className="form-control" type="date" value={form.harvest_date} onChange={set('harvest_date')} />
              </div>
            )}
            <div className="button-group" style={{ marginBottom: '1.5rem' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontWeight: 600 }}>
                <input type="checkbox" checked={form.is_organic} onChange={set('is_organic')} />
                {form.product_type === 'mango_pickle' ? '🌱 Organic ingredients (farmer-listed)' : '🌱 Organic'}
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontWeight: 600 }}>
                <input type="checkbox" checked={form.is_available} onChange={set('is_available')} />
                Available for sale
              </label>
            </div>
            <div className="button-group">
              <button type="button" className="btn btn-secondary" onClick={() => navigate('/farmer/dashboard')}>Cancel</button>
              <button className="btn btn-primary" style={{ flex: 1 }} disabled={loading}>{loading ? 'Saving...' : isEdit ? '✓ Update Product' : '🥭 List Product'}</button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
