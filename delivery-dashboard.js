// ============================================================================
// FARM DIRECT — PARTNER DRIVER PORTAL & FLEET INSPECTION CONTROLLER
// ============================================================================

(function () {
  'use strict';

  const token = localStorage.getItem('token');
  const user = JSON.parse(localStorage.getItem('user') || 'null');

  const ALLOWED_PORTAL_ROLES = ['delivery_partner', 'admin', 'super_admin'];
  if (!token || !user || !ALLOWED_PORTAL_ROLES.includes(user.role)) {
    localStorage.clear();
    window.location.href = 'delivery-login.html';
    return;
  }

  const IS_ADMIN_USER = user.role === 'admin' || user.role === 'super_admin';
  const BASE_URL = typeof API_BASE_URL !== 'undefined'
    ? API_BASE_URL
    : (window.API_URL || 'https://farm-direct-backend-p7zu.onrender.com/api');

  let cachedAssignments = [];
  let cachedAvailableOrders = [];
  let cachedProfile = null;
  let isTrackingActive = false;
  let activePrimaryAssignmentId = null;
  let geoWatchId = null;
  let currentLat = 18.5204;
  let currentLng = 73.8567;
  let mapInstance = null;
  let driverMarker = null;

  const STATUS_LABEL_MAP = {
    assigned: 'Assigned',
    picked_up: 'Picked Up',
    in_transit: 'In Transit',
    out_for_delivery: 'Out for Delivery',
    delivered: 'Delivered',
    cancelled: 'Cancelled',
    failed: 'Failed'
  };

  function formatStatusBadge(st) {
    const key = String(st || 'assigned').toLowerCase();
    const label = STATUS_LABEL_MAP[key] || key.replace(/_/g, ' ');
    return `<span class="status-badge status-${escapeHtml(key)}">${escapeHtml(label)}</span>`;
  }

  function applyIdentityUi(profile) {
    const displayName = (profile && profile.name) || user.name || 'Partner Driver';
    const initials = typeof getInitials === 'function'
      ? getInitials(displayName)
      : displayName.slice(0, 2).toUpperCase();

    const setTxt = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    };

    setTxt('driverPartnerName', displayName);
    setTxt('sidebarDriverName', displayName);
    setTxt('sidebarDriverAvatar', initials);
    setTxt('headerDriverAvatar', initials);

    if (IS_ADMIN_USER) {
      const roleLabel = user.role === 'super_admin' ? 'Super Admin Access' : 'Admin Access';
      setTxt('driverVehicleSummary', roleLabel);
      setTxt('sidebarDriverRole', roleLabel);
      setTxt('statAccountMode', 'Admin');
      setTxt('statAccountHint', 'Administrative Inspection');

      const sbAv = document.getElementById('sidebarDriverAvatar');
      const hdAv = document.getElementById('headerDriverAvatar');
      if (sbAv) sbAv.className = 'user-avatar admin-mode';
      if (hdAv) hdAv.className = 'user-avatar admin-mode';

      const banner = document.getElementById('adminPortalBanner');
      const hdrPill = document.getElementById('headerAdminModeBadge');
      const adminNav = document.getElementById('navDriverAdminReturn');
      if (banner) banner.style.display = 'flex';
      if (hdrPill) hdrPill.style.display = 'inline-flex';
      if (adminNav) adminNav.style.display = 'flex';

      const gpsBtn = document.getElementById('btnToggleGps');
      const gpsDesc = document.getElementById('gpsCardDesc');
      const gpsCoords = document.getElementById('gpsCoordsText');
      if (gpsBtn) gpsBtn.style.display = 'none';
      if (gpsDesc) {
        gpsDesc.textContent = 'Admin Access Mode: Live GPS location sharing requires a field Delivery Partner session with an active route.';
      }
      if (gpsCoords) gpsCoords.textContent = 'Driver GPS telemetry controls disabled in Admin Inspection Mode';
    } else {
      const vehSummary = profile && (profile.vehicle_type || profile.vehicle_number)
        ? [profile.vehicle_type, profile.vehicle_number].filter(Boolean).join(' · ')
        : 'Delivery Partner';
      setTxt('driverVehicleSummary', vehSummary);
      setTxt('sidebarDriverRole', 'Delivery Partner');
      setTxt('statAccountMode', 'Active');
      setTxt('statAccountHint', profile && profile.operating_district ? `${profile.operating_district} Hub` : 'Verified Partner');
    }
  }

  // Responsive Mobile Drawer & Desktop Collapse Controls (Matches style.css)
  const mobileBtn = document.getElementById('mobileMenuBtn');
  const appSidebar = document.getElementById('appSidebar');
  const backdrop = document.getElementById('sidebarBackdrop');

  function closeMobileDrawer() {
    if (appSidebar) appSidebar.classList.remove('drawer-open');
    if (backdrop) backdrop.classList.remove('active');
  }

  if (mobileBtn && appSidebar && backdrop) {
    mobileBtn.addEventListener('click', () => {
      appSidebar.classList.toggle('drawer-open');
      backdrop.classList.toggle('active');
    });
    backdrop.addEventListener('click', closeMobileDrawer);
  }

  const collapseBtn = document.getElementById('sidebarCollapseBtn');
  const layout = document.querySelector('.dashboard-layout');
  if (collapseBtn && layout) {
    collapseBtn.addEventListener('click', () => {
      layout.classList.toggle('sidebar-collapsed');
    });
  }

  // Section Switcher
  window.showDriverSection = function (viewId, title, navId) {
    document.querySelectorAll('.page-view').forEach(v => v.classList.remove('active'));
    document.querySelectorAll('.sidebar-nav .nav-item').forEach(b => b.classList.remove('active'));

    const targetView = document.getElementById(viewId);
    if (targetView) targetView.classList.add('active');

    const targetNav = document.getElementById(navId);
    if (targetNav) targetNav.classList.add('active');

    const breadcrumbEl = document.getElementById('driverBreadcrumb');
    if (breadcrumbEl) breadcrumbEl.textContent = title;

    closeMobileDrawer();

    if (viewId === 'driverOverviewView') {
      refreshDriverPortalData();
    } else if (viewId === 'driverActiveView') {
      loadDriverActiveDeliveries();
      setTimeout(initDeliveryMap, 200);
    } else if (viewId === 'driverAvailableView') {
      loadDriverAvailableOrders();
    } else if (viewId === 'driverCompletedView') {
      loadDriverCompletedTrips();
    } else if (viewId === 'driverProfileView') {
      renderDriverProfile();
    }
  };

  window.handleDriverLogout = function () {
    if (confirm('Sign out of the Partner Driver Portal?')) {
      if (isTrackingActive) stopGpsBroadcast();
      localStorage.clear();
      window.location.href = 'delivery-login.html';
    }
  };

  // Helper for Authenticated Fetch (Strictly enforces live account status)
  async function driverFetch(endpoint, options = {}) {
    const headers = options.headers || {};
    headers['Authorization'] = `Bearer ${token}`;
    if (!headers['Content-Type'] && !(options.body instanceof FormData)) {
      headers['Content-Type'] = 'application/json';
    }
    const res = await fetch(`${BASE_URL}${endpoint}`, { ...options, headers });
    if (res.status === 401 || res.status === 403) {
      let errMsg = 'Session expired or unauthorized portal access.';
      try {
        const clone = res.clone();
        const errData = await clone.json();
        if (errData && errData.error) errMsg = errData.error;
      } catch (_) {}
      // Distinguish route role protection vs user suspension/invalid token
      if (res.status === 401 || errMsg.toLowerCase().includes('suspended') || errMsg.toLowerCase().includes('approval') || errMsg.toLowerCase().includes('not found')) {
        alert(errMsg);
        localStorage.clear();
        window.location.href = 'delivery-login.html';
      }
    }
    return res;
  }

  async function syncDriverProfile() {
    try {
      const res = await driverFetch('/delivery/profile');
      if (!res.ok) return null;
      const data = await res.json();
      const p = data.partner;
      if (!p) return null;

      if (p.status !== 'active') {
        alert(`Your account is currently '${p.status}'. Contact platform administration.`);
        localStorage.clear();
        window.location.href = 'delivery-login.html';
        return null;
      }
      cachedProfile = p;
      applyIdentityUi(p);
      return p;
    } catch (err) {
      console.warn('Portal profile sync warning:', err.message);
      applyIdentityUi(null);
      return null;
    }
  }

  // ============================================================================
  // GPS LIVE LOCATION TRACKING (Active Delivery Partners Only)
  // ============================================================================
  window.toggleGpsTracking = function () {
    if (IS_ADMIN_USER) {
      showToast('Live GPS broadcast is only available for active delivery partners.', 'info');
      return;
    }
    if (isTrackingActive) {
      stopGpsBroadcast();
    } else {
      startGpsBroadcast();
    }
  };

  function startGpsBroadcast() {
    if (!navigator.geolocation) {
      alert('Geolocation is not supported by your browser or device.');
      return;
    }

    const btn = document.getElementById('btnToggleGps');
    const badge = document.getElementById('gpsStatusBadge');
    const coordsEl = document.getElementById('gpsCoordsText');

    isTrackingActive = true;
    if (btn) {
      btn.textContent = 'Stop Sharing Location';
      btn.style.background = '#DC2626';
      btn.style.borderColor = '#B91C1C';
    }
    if (badge) {
      badge.className = 'driver-badge-live active';
      badge.innerHTML = '<span class="pulse-dot"></span> Live Sharing';
    }

    driverFetch('/delivery/toggle-location-sharing', {
      method: 'POST',
      body: JSON.stringify({ is_sharing: true })
    }).catch(err => console.error(err));

    showToast('GPS location sharing started.', 'success');

    geoWatchId = navigator.geolocation.watchPosition(
      (pos) => {
        currentLat = pos.coords.latitude;
        currentLng = pos.coords.longitude;
        const speed = pos.coords.speed ? (pos.coords.speed * 3.6).toFixed(1) : 0;
        const accuracy = Math.round(pos.coords.accuracy || 10);

        if (coordsEl) {
          coordsEl.textContent = `Lat: ${currentLat.toFixed(5)}, Lng: ${currentLng.toFixed(5)} (±${accuracy}m) · Speed: ${speed} km/h`;
        }

        driverFetch('/delivery/location-update', {
          method: 'POST',
          body: JSON.stringify({
            assignment_id: activePrimaryAssignmentId,
            latitude: currentLat,
            longitude: currentLng,
            speed_kmh: parseFloat(speed) || 0
          })
        }).catch(e => console.warn('GPS update note:', e));

        updateDriverMarker(currentLat, currentLng);
      },
      (err) => {
        if (coordsEl) coordsEl.textContent = `GPS Alert: ${err.message}. Status updates remain usable manually.`;
      },
      {
        enableHighAccuracy: true,
        maximumAge: 15000,
        timeout: 25000
      }
    );
  }

  function stopGpsBroadcast() {
    if (geoWatchId) {
      navigator.geolocation.clearWatch(geoWatchId);
      geoWatchId = null;
    }
    isTrackingActive = false;

    const btn = document.getElementById('btnToggleGps');
    const badge = document.getElementById('gpsStatusBadge');
    const coordsEl = document.getElementById('gpsCoordsText');

    if (btn) {
      btn.textContent = 'Start Sharing Live GPS';
      btn.style.background = '#D97706';
      btn.style.borderColor = '#B45309';
    }
    if (badge) {
      badge.className = 'driver-badge-live inactive';
      badge.innerHTML = '<span class="pulse-dot" style="background:#94A3B8;"></span> Offline';
    }
    if (coordsEl) coordsEl.textContent = 'GPS: Standby';

    driverFetch('/delivery/toggle-location-sharing', {
      method: 'POST',
      body: JSON.stringify({ is_sharing: false })
    }).catch(err => console.error(err));

    showToast('GPS location sharing stopped.', 'info');
  }

  // ============================================================================
  // LEAFLET ROUTE MAP
  // ============================================================================
  function initDeliveryMap() {
    const mapEl = document.getElementById('deliveryMap');
    if (!mapEl || typeof L === 'undefined') return;

    if (!mapInstance) {
      mapInstance = L.map('deliveryMap').setView([currentLat, currentLng], 12);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenStreetMap contributors',
        maxZoom: 18
      }).addTo(mapInstance);

      driverMarker = L.marker([currentLat, currentLng]).addTo(mapInstance)
        .bindPopup('<b>Vehicle / Hub Position</b>')
        .openPopup();
    } else {
      mapInstance.invalidateSize();
    }
  }

  function updateDriverMarker(lat, lng) {
    if (!mapInstance || typeof L === 'undefined') return;
    if (!driverMarker) {
      driverMarker = L.marker([lat, lng]).addTo(mapInstance).bindPopup('<b>Vehicle Position</b>');
    } else {
      driverMarker.setLatLng([lat, lng]);
    }
    mapInstance.panTo([lat, lng]);
  }

  // ============================================================================
  // SHARED CARD RENDERER & OVERVIEW
  // ============================================================================
  function renderShipmentCard(a, compact = false) {
    const asnId = a.assignment_id || a.id;
    const st = (a.delivery_status || a.status || 'assigned').toLowerCase();
    const pickupLoc = a.farmer_pickup_location || a.pickup_address || a.farmer_district || 'Farm Pickup';
    const deliveryLoc = a.buyer_delivery_address || a.delivery_address || a.buyer_district || 'Delivery Destination';
    const assignedDate = a.assigned_at || a.pickup_time || a.created_at;

    return `
      <div class="delivery-order-card">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:10px; margin-bottom:14px;">
          <div>
            <span style="font-size:12px; font-weight:700; color:#B45309; text-transform:uppercase; letter-spacing:0.4px;">
              Assignment #ASN-${asnId}${IS_ADMIN_USER && a.partner_name ? ` · Driver: ${escapeHtml(a.partner_name)}` : ''}
            </span>
            <h3 style="margin:4px 0 2px; font-size:18px; color:var(--primary);">
              ${escapeHtml(a.crop_name || 'Agricultural Produce')} — ${a.quantity} kg
            </h3>
            <span style="font-size:13px; color:var(--ink-soft);">
              Order #ORD-${a.order_id} · Total Value: ₹${Number(a.total_price || 0).toLocaleString('en-IN')}
            </span>
          </div>
          ${formatStatusBadge(st)}
        </div>

        <div class="delivery-route-grid">
          <div>
            <strong style="display:block; color:#143D2B; font-size:12px; letter-spacing:0.4px; margin-bottom:4px;">📍 1. FARM PICKUP</strong>
            <div style="font-weight:600; font-size:14px;">${escapeHtml(a.farmer_name || 'Farmer')}</div>
            <div style="font-size:13px; color:var(--ink-soft); margin-top:2px;">
              ${escapeHtml(pickupLoc)}${a.farmer_district ? ` (${escapeHtml(a.farmer_district)})` : ''}
            </div>
            ${a.farmer_phone ? `<div style="font-size:13px; margin-top:4px;">📞 <a href="tel:${escapeHtml(a.farmer_phone)}">${escapeHtml(a.farmer_phone)}</a></div>` : ''}
          </div>
          <div>
            <strong style="display:block; color:#0369A1; font-size:12px; letter-spacing:0.4px; margin-bottom:4px;">🏁 2. DELIVERY DESTINATION</strong>
            <div style="font-weight:600; font-size:14px;">${escapeHtml(a.buyer_name || 'Customer')}</div>
            <div style="font-size:13px; color:var(--ink-soft); margin-top:2px;">
              ${escapeHtml(deliveryLoc)}${a.buyer_district ? ` (${escapeHtml(a.buyer_district)})` : ''}
            </div>
            ${a.buyer_phone ? `<div style="font-size:13px; margin-top:4px;">📞 <a href="tel:${escapeHtml(a.buyer_phone)}">${escapeHtml(a.buyer_phone)}</a></div>` : ''}
          </div>
        </div>

        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
          <div style="font-size:12.5px; color:var(--ink-muted);">
            Assigned: ${assignedDate ? new Date(assignedDate).toLocaleDateString('en-IN') : 'Recent'}
          </div>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            ${st === 'assigned' ? `
              <button type="button" class="delivery-step-btn" style="background:#2E7D32; color:#FFF;" onclick="advanceDeliveryStatus(${asnId}, 'picked_up')">
                ✓ Mark Picked Up
              </button>
            ` : ''}
            ${st === 'picked_up' ? `
              <button type="button" class="delivery-step-btn" style="background:#0369A1; color:#FFF;" onclick="advanceDeliveryStatus(${asnId}, 'in_transit')">
                🚚 Mark In Transit
              </button>
            ` : ''}
            ${st === 'in_transit' ? `
              <button type="button" class="delivery-step-btn" style="background:#6D28D9; color:#FFF;" onclick="advanceDeliveryStatus(${asnId}, 'out_for_delivery')">
                📦 Out for Delivery
              </button>
              <button type="button" class="delivery-step-btn" style="background:#143D2B; color:#FFF;" onclick="openProofModal(${asnId})">
                ✓ Mark Delivered
              </button>
            ` : ''}
            ${st === 'out_for_delivery' ? `
              <button type="button" class="delivery-step-btn" style="background:#143D2B; color:#FFF;" onclick="openProofModal(${asnId})">
                ✓ Handover &amp; Proof of Delivery
              </button>
            ` : ''}
            ${compact ? '' : ''}
          </div>
        </div>
      </div>
    `;
  }

  window.refreshDriverPortalData = async function () {
    await Promise.all([
      loadDriverActiveDeliveries(),
      loadDriverAvailableOrders()
    ]);
    updateOverviewStatsAndPreview();
  };

  function updateOverviewStatsAndPreview() {
    const active = cachedAssignments.filter(a => !['delivered', 'failed', 'cancelled'].includes((a.delivery_status || a.status || '').toLowerCase()));
    const completed = cachedAssignments.filter(a => (a.delivery_status || a.status || '').toLowerCase() === 'delivered');

    const setVal = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    };

    setVal('statActiveDeliveries', active.length);
    setVal('statAvailableOrders', cachedAvailableOrders.length);
    setVal('statCompletedTrips', completed.length);
    setVal('activeShipmentBadge', active.length);
    setVal('availableOrdersBadge', cachedAvailableOrders.length);

    const ovBox = document.getElementById('overviewActivePreview');
    if (!ovBox) return;

    if (active.length === 0) {
      ovBox.innerHTML = `
        <div style="text-align:center; padding:26px; color:var(--ink-soft);">
          <p style="margin:0 0 12px 0;">${IS_ADMIN_USER ? 'No active fleet shipments across the platform right now.' : 'No active deliveries assigned to you right now.'}</p>
          <button type="button" class="btn-primary btn-small" onclick="showDriverSection('driverAvailableView', 'Available Pickups', 'navDriverAvailable')">
            Browse Available Pickups
          </button>
        </div>
      `;
    } else {
      ovBox.innerHTML = active.slice(0, 3).map(a => renderShipmentCard(a, true)).join('');
    }
  }

  // ============================================================================
  // 1. ACTIVE SHIPMENTS
  // ============================================================================
  window.loadDriverActiveDeliveries = async function () {
    const container = document.getElementById('activeShipmentsList');
    if (container && cachedAssignments.length === 0) {
      container.innerHTML = '<div class="card-box" style="text-align:center; padding:28px; color:var(--ink-soft);">Loading assigned deliveries...</div>';
    }

    try {
      const res = await driverFetch('/delivery/assigned');
      if (!res.ok) throw new Error('Failed to load assignments');
      const data = await res.json();
      cachedAssignments = Array.isArray(data) ? data : (data.assignments || []);

      const active = cachedAssignments.filter(a => {
        const st = (a.delivery_status || a.status || 'assigned').toLowerCase();
        return !['delivered', 'failed', 'cancelled'].includes(st);
      });
      activePrimaryAssignmentId = active.length > 0 ? (active[0].assignment_id || active[0].id) : null;

      updateOverviewStatsAndPreview();

      if (!container) return;
      if (active.length === 0) {
        container.innerHTML = `
          <div class="card-box" style="text-align:center; padding:36px 20px;">
            <h3 style="margin-bottom:6px; color:var(--primary);">No Active Deliveries Right Now</h3>
            <p style="color:var(--ink-soft); margin-bottom:16px;">
              ${IS_ADMIN_USER ? 'No shipments are currently in transit across the fleet.' : 'Check Available Pickups to accept a new confirmed farm order.'}
            </p>
            <button type="button" class="btn-primary" onclick="showDriverSection('driverAvailableView', 'Available Pickups', 'navDriverAvailable')">
              View Available Pickups
            </button>
          </div>
        `;
        return;
      }

      container.innerHTML = active.map(a => renderShipmentCard(a, false)).join('');
    } catch (err) {
      if (container) {
        container.innerHTML = '<div class="card-box" style="color:#DC2626; text-align:center; padding:24px;">Failed to load deliveries.</div>';
      }
    }
  };
  const loadDriverActiveDeliveries = window.loadDriverActiveDeliveries;

  window.advanceDeliveryStatus = async function (assignmentId, nextStatus) {
    const readable = nextStatus.replace(/_/g, ' ');
    if (!confirm(`Update delivery status to "${readable}"?`)) return;

    try {
      const res = await driverFetch('/delivery/status', {
        method: 'PUT',
        body: JSON.stringify({ assignment_id: assignmentId, status: nextStatus })
      });
      const data = await res.json();
      if (res.ok) {
        showToast(`Delivery marked as ${readable}!`, 'success');
        await loadDriverActiveDeliveries();
      } else {
        showToast(data.error || 'Failed to update status', 'error');
      }
    } catch (err) {
      showToast('Connection failed while updating delivery status', 'error');
    }
  };

  // Proof of Delivery Handover Modal
  window.openProofModal = function (assignmentId) {
    document.getElementById('proofAssignmentId').value = assignmentId;
    document.getElementById('recipientName').value = '';
    document.getElementById('deliveryNotes').value = '';
    const fileEl = document.getElementById('deliveryPhotoProof');
    if (fileEl) fileEl.value = '';
    const modal = document.getElementById('proofModal');
    if (modal) modal.style.display = 'flex';
  };

  window.closeProofModal = function () {
    const modal = document.getElementById('proofModal');
    if (modal) modal.style.display = 'none';
  };

  window.submitProofOfDelivery = async function () {
    const assignmentId = document.getElementById('proofAssignmentId').value;
    const recipientName = document.getElementById('recipientName').value.trim();
    const notes = document.getElementById('deliveryNotes').value.trim();
    const photoInput = document.getElementById('deliveryPhotoProof');

    if (!recipientName) {
      showToast('Recipient name is required to complete handover.', 'error');
      return;
    }

    const btn = document.getElementById('btnSubmitProof');
    setLoading(btn, true);

    let photoUrl = null;
    if (photoInput && photoInput.files && photoInput.files[0]) {
      try {
        if (typeof compressImage === 'function') {
          photoUrl = await compressImage(photoInput.files[0]);
        }
      } catch (e) {
        console.warn('Photo compression skipped:', e);
      }
    }

    try {
      const payload = {
        assignment_id: parseInt(assignmentId, 10),
        proof_type: 'delivery',
        recipient_name: recipientName,
        notes: notes || 'Delivery completed successfully',
        photo_url: photoUrl,
        latitude: currentLat,
        longitude: currentLng
      };

      const res = await driverFetch('/delivery/proof', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (res.ok) {
        showToast('Delivery completed & handover proof recorded!', 'success');
        closeProofModal();
        await loadDriverActiveDeliveries();
      } else {
        showToast(data.error || 'Failed to submit proof', 'error');
      }
    } catch (err) {
      showToast('Connection failed while submitting proof', 'error');
    } finally {
      setLoading(btn, false);
    }
  };

  // ============================================================================
  // 2. AVAILABLE PICKUP ORDERS
  // ============================================================================
  window.loadDriverAvailableOrders = async function () {
    const tbody = document.querySelector('#availableOrdersTable tbody');
    try {
      const res = await driverFetch('/delivery/available');
      if (!res.ok) throw new Error('Failed to fetch available orders');
      const data = await res.json();
      cachedAvailableOrders = data.orders || [];

      const badgeEl = document.getElementById('availableOrdersBadge');
      if (badgeEl) badgeEl.textContent = cachedAvailableOrders.length;
      const statEl = document.getElementById('statAvailableOrders');
      if (statEl) statEl.textContent = cachedAvailableOrders.length;

      if (!tbody) return;
      if (cachedAvailableOrders.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:24px; color:var(--ink-soft);">No unassigned ready orders available for pickup right now.</td></tr>';
        return;
      }

      tbody.innerHTML = cachedAvailableOrders.map(o => `
        <tr>
          <td><strong>#ORD-${o.id}</strong></td>
          <td>${escapeHtml(o.crop_name)} (${o.quantity} kg)</td>
          <td>${escapeHtml(o.farmer_district || o.farmer_location || 'Farm Hub')}</td>
          <td>${escapeHtml(o.buyer_district || o.buyer_location || 'Customer Area')}</td>
          <td><strong>₹${Number(o.total_price || 0).toLocaleString('en-IN')}</strong></td>
          <td>
            ${IS_ADMIN_USER
              ? `<a href="admin-dashboard.html" class="btn-secondary btn-small" style="text-decoration:none;">Assign Partner ↗</a>`
              : `<button type="button" class="btn-primary btn-small" onclick="claimDeliveryOrder(${o.id})">Accept Pickup</button>`}
          </td>
        </tr>
      `).join('');
    } catch (err) {
      if (tbody) {
        tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; color:#DC2626; padding:24px;">Failed to load available pickup orders.</td></tr>';
      }
    }
  };
  const loadDriverAvailableOrders = window.loadDriverAvailableOrders;

  window.claimDeliveryOrder = async function (orderId) {
    if (IS_ADMIN_USER) {
      showToast('Use Admin Console Orders to assign a delivery partner.', 'info');
      return;
    }
    if (!confirm(`Claim pickup and delivery responsibility for Order #ORD-${orderId}?`)) return;

    try {
      const res = await driverFetch('/delivery/claim', {
        method: 'POST',
        body: JSON.stringify({ order_id: orderId })
      });
      const data = await res.json();
      if (res.ok) {
        showToast('Pickup claimed! Opening Assigned Deliveries...', 'success');
        await refreshDriverPortalData();
        showDriverSection('driverActiveView', 'Assigned Deliveries', 'navDriverActive');
      } else {
        showToast(data.error || 'Failed to claim pickup', 'error');
      }
    } catch (err) {
      showToast('Connection failed while claiming order', 'error');
    }
  };

  // ============================================================================
  // 3. DELIVERY HISTORY
  // ============================================================================
  window.loadDriverCompletedTrips = async function () {
    const tbody = document.querySelector('#completedTripsTable tbody');
    if (!tbody) return;
    tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:24px;">Loading delivery history...</td></tr>';

    try {
      const res = await driverFetch('/delivery/assigned');
      const data = await res.json();
      const all = Array.isArray(data) ? data : (data.assignments || []);
      const completed = all.filter(a => (a.delivery_status || a.status || '').toLowerCase() === 'delivered');

      if (completed.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:24px; color:var(--ink-soft);">No completed deliveries recorded yet.</td></tr>';
        return;
      }

      tbody.innerHTML = completed.map(c => {
        const asnId = c.assignment_id || c.id;
        const delTime = c.delivery_time || c.delivered_at;
        const dest = c.buyer_delivery_address || c.delivery_address || c.buyer_district || 'Customer Address';
        return `
          <tr>
            <td><strong>#ASN-${asnId}</strong>${IS_ADMIN_USER && c.partner_name ? `<br><small>${escapeHtml(c.partner_name)}</small>` : ''}</td>
            <td>#ORD-${c.order_id}</td>
            <td>${escapeHtml(c.crop_name || 'Produce')} (${c.quantity} kg)</td>
            <td>${escapeHtml(c.buyer_name || 'Buyer')} (${escapeHtml(dest)})</td>
            <td>${delTime ? new Date(delTime).toLocaleString('en-IN') : 'Delivered'}</td>
            <td>${escapeHtml(c.delivery_notes || c.notes || 'Delivered')}</td>
          </tr>
        `;
      }).join('');
    } catch (err) {
      tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; color:#DC2626; padding:24px;">Failed to load delivery history.</td></tr>';
    }
  };
  const loadDriverCompletedTrips = window.loadDriverCompletedTrips;

  // ============================================================================
  // 4. PROFILE VIEW (Driver Profile vs Admin Access Summary)
  // ============================================================================
  function renderDriverProfile() {
    const card = document.getElementById('driverProfileCard');
    if (!card) return;
    const p = cachedProfile || user;

    if (IS_ADMIN_USER) {
      card.innerHTML = `
        <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:12px; padding-bottom:16px; border-bottom:1px solid var(--border-light); margin-bottom:16px;">
          <div>
            <h3 style="margin:0 0 4px 0; color:var(--primary);">${escapeHtml(p.name)}</h3>
            <span style="font-size:13px; color:var(--ink-soft);">${escapeHtml(p.email)}</span>
          </div>
          <span class="status-badge status-active">${escapeHtml(user.role.replace('_', ' ').toUpperCase())}</span>
        </div>
        <p style="font-size:13.5px; color:var(--ink-soft); margin:0 0 16px 0; line-height:1.5;">
          You are authenticated via <strong>Administrative Access</strong>. Administrator accounts do not require a delivery vehicle profile and retain separate platform management permissions.
        </p>
        <a href="admin-dashboard.html" class="btn-primary" style="display:inline-flex; text-decoration:none;">
          Open Admin Console →
        </a>
      `;
      return;
    }

    card.innerHTML = `
      <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:12px; padding-bottom:16px; border-bottom:1px solid var(--border-light); margin-bottom:16px;">
        <div>
          <h3 style="margin:0 0 4px 0; color:var(--primary);">${escapeHtml(p.name)}</h3>
          <span style="font-size:13px; color:var(--ink-soft);">${escapeHtml(p.email)}${p.phone ? ` · ${escapeHtml(p.phone)}` : ''}</span>
        </div>
        <span class="status-badge status-active">${escapeHtml(p.status || 'active')}</span>
      </div>
      <div class="delivery-route-grid" style="margin-bottom:0;">
        <div>
          <span style="font-size:11.5px; color:var(--ink-muted); text-transform:uppercase; font-weight:700; display:block;">Vehicle Type &amp; Plate</span>
          <strong style="font-size:15px;">${escapeHtml(p.vehicle_type || 'Standard Cargo')}</strong>
          <div style="font-size:13px; color:var(--ink-soft);">${escapeHtml(p.vehicle_number || 'Unregistered')}</div>
        </div>
        <div>
          <span style="font-size:11.5px; color:var(--ink-muted); text-transform:uppercase; font-weight:700; display:block;">Driving License &amp; Hub</span>
          <strong style="font-size:15px;">${escapeHtml(p.license_number || 'Verified by Admin')}</strong>
          <div style="font-size:13px; color:var(--ink-soft);">Hub: ${escapeHtml(p.operating_district || p.district || p.location || 'Regional')}</div>
        </div>
      </div>
    `;
  }

  // ============================================================================
  // 5. ISSUE TICKET SUBMISSION
  // ============================================================================
  const issueForm = document.getElementById('driverIssueForm');
  if (issueForm) {
    issueForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = document.getElementById('btnSubmitDriverIssue');
      setLoading(btn, true);

      const orderId = document.getElementById('issueOrderId').value;
      const category = document.getElementById('issueCategory').value;
      const description = document.getElementById('issueDescription').value.trim();

      try {
        const res = await driverFetch('/complaints', {
          method: 'POST',
          body: JSON.stringify({
            order_id: orderId ? parseInt(orderId, 10) : null,
            category,
            subject: `Delivery Alert: ${category.replace('_', ' ')} on Order #${orderId}`,
            description
          })
        });
        const data = await res.json();
        if (res.ok) {
          showToast('Issue report submitted to platform support.', 'success');
          issueForm.reset();
        } else {
          showToast(data.error || 'Failed to submit issue report', 'error');
        }
      } catch (err) {
        showToast('Connection failed while submitting ticket', 'error');
      } finally {
        setLoading(btn, false);
      }
    });
  }

  // ============================================================================
  // BOOTSTRAP PORTAL
  // ============================================================================
  applyIdentityUi(null);
  syncDriverProfile().then(() => {
    refreshDriverPortalData();
  });

})();
