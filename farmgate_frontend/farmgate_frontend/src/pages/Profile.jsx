import { useEffect, useState } from 'react';
import {
  BadgeCheck,
  Camera,
  Edit3,
  Mail,
  MapPin,
  Package,
  Phone,
  Save,
  ShoppingBag,
  UserRound,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { authAPI, ordersAPI, productsAPI, resolveMediaUrl } from '../api';
import { useAuth } from '../context/AuthContext';

export default function Profile() {
  const { user, loading, updateUser } = useAuth();
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [profileImage, setProfileImage] = useState(null);
  const [profileImagePreview, setProfileImagePreview] = useState('');
  const [stats, setStats] = useState(null);
  const [form, setForm] = useState(() => ({
    first_name: user?.first_name || '',
    last_name: user?.last_name || '',
    email: user?.email || '',
    phone: user?.phone || '',
    village: user?.village || '',
    district: user?.district || '',
    state: user?.state || '',
    bio: user?.bio || '',
    delivery_pincodes: user?.delivery_pincodes?.join(', ') || '',
    delivery_fee: user?.delivery_fee ?? '0.00',
    estimated_delivery_days: user?.estimated_delivery_days || '',
  }));

  useEffect(() => {
    if (user) {
      const request = user.role === 'farmer'
        ? Promise.all([ordersAPI.farmerOrders(), productsAPI.myProducts()])
        : Promise.all([ordersAPI.myOrders()]);
      request
        .then(results => {
          if (user.role === 'farmer') {
            const [orders, products] = results;
            setStats({
              primary: orders.length,
              primaryLabel: 'Orders received',
              secondary: products.length,
              secondaryLabel: 'Products listed',
              revenue: orders
                .filter(order => order.status !== 'cancelled')
                .reduce((sum, order) => sum + parseFloat(order.total_amount), 0),
            });
          } else {
            const [orders] = results;
            setStats({
              primary: orders.length,
              primaryLabel: 'Orders placed',
              secondary: orders.filter(order => order.status === 'delivered').length,
              secondaryLabel: 'Delivered',
            });
          }
        })
        .catch(() => {});
    }
  }, [user]);

  if (loading) return <div className="spinner" style={{ marginTop: '4rem' }} />;
  if (!user) return <div className="container section">No user data available.</div>;

  const startEditing = () => {
    setForm({
      first_name: user.first_name || '',
      last_name: user.last_name || '',
      email: user.email || '',
      phone: user.phone || '',
      village: user.village || '',
      district: user.district || '',
      state: user.state || '',
      bio: user.bio || '',
      delivery_pincodes: user.delivery_pincodes?.join(', ') || '',
      delivery_fee: user.delivery_fee ?? '0.00',
      estimated_delivery_days: user.estimated_delivery_days || '',
    });
    setProfileImage(null);
    setProfileImagePreview('');
    setEditing(true);
  };

  const cancelEditing = () => {
    setProfileImage(null);
    setProfileImagePreview('');
    setEditing(false);
  };

  const updateField = event => {
    const { name, value } = event.target;
    setForm(current => ({ ...current, [name]: value }));
  };

  const handleImage = event => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Please select an image file');
      return;
    }
    setProfileImage(file);
    const reader = new FileReader();
    reader.onload = () => setProfileImagePreview(String(reader.result));
    reader.readAsDataURL(file);
  };

  const submitProfile = async event => {
    event.preventDefault();
    setSaving(true);
    try {
      const payload = new FormData();
    Object.entries(form).forEach(([key, value]) => {
      if (user.role !== 'farmer' && [
        'delivery_pincodes',
        'delivery_fee',
        'estimated_delivery_days',
      ].includes(key)) return;
      payload.append(key, value);
    });
      if (profileImage) payload.append('profile_pic', profileImage);
      const res = await authAPI.updateProfile(payload);
      updateUser(res.data);
      setEditing(false);
      setProfileImage(null);
      setProfileImagePreview('');
      toast.success('Profile updated successfully');
    } catch (err) {
      const data = err.response?.data;
      toast.error(data ? Object.values(data).flat().join(' ') : 'Failed to update profile');
    } finally {
      setSaving(false);
    }
  };

  const fullName = [user.first_name, user.last_name].filter(Boolean).join(' ') || user.username;
  const initials = `${user.first_name?.[0] || ''}${user.last_name?.[0] || user.username?.[0] || ''}`.toUpperCase();
  const profilePic = profileImagePreview || resolveMediaUrl(user.profile_pic);
  const joinDate = user.created_at
    ? new Date(user.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })
    : 'Not available';
  const location = [user.village, user.district, user.state].filter(Boolean).join(', ');

  return (
    <div className="profile-page section">
      <div className="container">
        <div className="profile-hero">
          <div className="profile-cover">
            <span className={`profile-role-pill ${user.role}`}>
              {user.role === 'farmer'
                ? (user.is_verified ? 'Phone-verified Farmer' : 'Farmer')
                : 'Customer'}
            </span>
          </div>
          <div className="profile-identity">
            <div className="profile-avatar-wrap">
              {profilePic
                ? <img className="profile-avatar" src={profilePic} alt={fullName} />
                : <div className="profile-avatar profile-avatar-initials">{initials}</div>
              }
              {editing && (
                <label className="profile-camera-button" title="Change profile photo">
                  <Camera size={18} />
                  <input type="file" accept="image/*" onChange={handleImage} hidden />
                </label>
              )}
            </div>
            <div className="profile-heading">
              <div className="profile-name-row">
                <h1>{fullName}</h1>
                {user.is_verified && <BadgeCheck className="verified-icon" size={22} aria-label="Verified account" />}
              </div>
              <p>@{user.username}</p>
              {location && <p className="profile-location"><MapPin size={15} /> {location}</p>}
            </div>
            <button type="button" className="btn btn-primary profile-edit-button" onClick={() => editing ? cancelEditing() : startEditing()}>
              {editing ? <><X size={16} /> Cancel</> : <><Edit3 size={16} /> Edit Profile</>}
            </button>
          </div>
        </div>

        {stats && (
          <div className="profile-stats">
            <div className="profile-stat-card">
              {user.role === 'farmer' ? <Package size={22} /> : <ShoppingBag size={22} />}
              <div><strong>{stats.primary}</strong><span>{stats.primaryLabel}</span></div>
            </div>
            <div className="profile-stat-card">
              <BadgeCheck size={22} />
              <div><strong>{stats.secondary}</strong><span>{stats.secondaryLabel}</span></div>
            </div>
            {typeof stats.revenue === 'number' && (
              <div className="profile-stat-card">
                <span className="profile-stat-currency">₹</span>
                <div><strong>₹{stats.revenue.toFixed(0)}</strong><span>Total revenue</span></div>
              </div>
            )}
          </div>
        )}

        {editing ? (
          <form className="profile-content-card" onSubmit={submitProfile}>
            <div className="profile-section-heading">
              <div>
                <h2>Edit personal details</h2>
                <p>Keep your Farm 2 Door account information up to date.</p>
              </div>
            </div>
            <div className="profile-form-grid">
              <div className="form-group">
                <label className="form-label">First name</label>
                <input className="form-control" name="first_name" value={form.first_name} onChange={updateField} maxLength={150} />
              </div>
              <div className="form-group">
                <label className="form-label">Last name</label>
                <input className="form-control" name="last_name" value={form.last_name} onChange={updateField} maxLength={150} />
              </div>
              <div className="form-group">
                <label className="form-label">Email address</label>
                <input className="form-control" type="email" name="email" value={form.email} onChange={updateField} maxLength={254} />
              </div>
              <div className="form-group">
                <label className="form-label">Phone number</label>
                <input className="form-control" name="phone" value={form.phone} onChange={updateField} maxLength={15} />
              </div>
              <div className="form-group">
                <label className="form-label">Village / Area</label>
                <input className="form-control" name="village" value={form.village} onChange={updateField} maxLength={100} />
              </div>
              <div className="form-group">
                <label className="form-label">District</label>
                <input className="form-control" name="district" value={form.district} onChange={updateField} maxLength={100} />
              </div>
              <div className="form-group">
                <label className="form-label">State</label>
                <input className="form-control" name="state" value={form.state} onChange={updateField} maxLength={100} />
              </div>
              <div className="form-group">
                <label className="form-label">Username</label>
                <input className="form-control" value={user.username} disabled />
              </div>
              <div className="form-group profile-bio-field">
                <label className="form-label">About</label>
                <textarea className="form-control" name="bio" value={form.bio} onChange={updateField} rows={4} maxLength={1000} placeholder="Tell others about yourself or your farm..." />
              </div>
            </div>
            {user.role === 'farmer' && (
              <section className="profile-content-card" style={{ marginTop: '1.5rem' }}>
                <div className="profile-section-heading">
                  <div>
                    <h2>Delivery settings</h2>
                    <p>Customers can order only to PIN codes you support.</p>
                  </div>
                  <MapPin size={22} />
                </div>
                <div className="profile-form-grid">
                  <div className="form-group profile-bio-field">
                    <label className="form-label" htmlFor="delivery-pincodes">Serviceable PIN codes</label>
                    <textarea
                      id="delivery-pincodes"
                      className="form-control"
                      name="delivery_pincodes"
                      value={form.delivery_pincodes}
                      onChange={updateField}
                      rows={3}
                      placeholder="563135, 560001"
                    />
                    <small className="checkout-note">Separate valid six-digit Indian PIN codes with commas. Leave blank to disable delivery checkout.</small>
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="delivery-fee">Delivery fee per order (₹)</label>
                    <input
                      id="delivery-fee"
                      className="form-control"
                      type="number"
                      name="delivery_fee"
                      min="0"
                      step="0.01"
                      value={form.delivery_fee}
                      onChange={updateField}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="delivery-days">Estimated delivery time (days)</label>
                    <input
                      id="delivery-days"
                      className="form-control"
                      type="number"
                      name="estimated_delivery_days"
                      min="1"
                      step="1"
                      value={form.estimated_delivery_days}
                      onChange={updateField}
                    />
                  </div>
                </div>
              </section>
            )}
            <div className="profile-form-actions">
              <button type="button" className="btn btn-secondary" onClick={cancelEditing}>Cancel</button>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                <Save size={16} /> {saving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        ) : (
          <div className="profile-details-grid">
            <section className="profile-content-card">
              <div className="profile-section-heading">
                <div><h2>Personal information</h2><p>Visible account details</p></div>
                <UserRound size={22} />
              </div>
              <div className="profile-detail-list">
                <div className="profile-detail-row"><span>Full name</span><strong>{fullName}</strong></div>
                <div className="profile-detail-row"><span>Username</span><strong>@{user.username}</strong></div>
                <div className="profile-detail-row"><span>Email</span><strong><Mail size={15} /> {user.email || 'Not provided'}</strong></div>
                <div className="profile-detail-row"><span>Phone</span><strong><Phone size={15} /> {user.phone || 'Not provided'}</strong></div>
                <div className="profile-detail-row"><span>Account role</span><strong className="profile-role-text">{user.role}</strong></div>
                <div className="profile-detail-row"><span>Member since</span><strong>{joinDate}</strong></div>
              </div>
            </section>
            <section className="profile-content-card">
              <div className="profile-section-heading">
                <div><h2>{user.role === 'farmer' ? 'Farm location' : 'Location'}</h2><p>Address information</p></div>
                <MapPin size={22} />
              </div>
              <div className="profile-location-grid">
                <div><span>Village / Area</span><strong>{user.village || 'Not provided'}</strong></div>
                <div><span>District</span><strong>{user.district || 'Not provided'}</strong></div>
                <div><span>State</span><strong>{user.state || 'Not provided'}</strong></div>
              </div>
              <div className="profile-about">
                <span>About</span>
                <p>{user.bio || (user.role === 'farmer' ? 'Add a short introduction about your farm.' : 'Add a short introduction about yourself.')}</p>
              </div>
              {user.role === 'farmer' && (
                <div className="profile-about">
                  <span>Delivery settings</span>
                  <p>{user.delivery_pincodes?.length
                    ? `Available PIN codes: ${user.delivery_pincodes.join(', ')}`
                    : 'Delivery coverage is not configured.'}</p>
                  <p>Delivery fee: ₹{Number(user.delivery_fee || 0).toFixed(2)} per order</p>
                  <p>{user.estimated_delivery_days
                    ? `Estimated delivery: ${user.estimated_delivery_days} day(s)`
                    : 'Estimated delivery time not set'}</p>
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
