// ============================================================================
// FARM DIRECT — PLATFORM ADMINISTRATION DASHBOARD CONTROLLER
// ============================================================================

(function () {
  'use strict';

  const token = localStorage.getItem('token');
  const user = JSON.parse(localStorage.getItem('user') || 'null');

  // Verify Admin Authentication
  if (!token || !user || (user.role !== 'admin' && user.role !== 'super_admin')) {
    alert('Access restricted. Please log in with an administrator account.');
    localStorage.clear();
    window.location.href = 'admin-login.html';
    return;
  }

  const BASE_URL = typeof API_BASE_URL !== 'undefined' ? API_BASE_URL : (window.API_URL || 'http://localhost:5000/api');

  // UI Setup
  const adminUserNameEl = document.getElementById('adminUserName');
  if (adminUserNameEl) adminUserNameEl.textContent = user.name || 'Admin';

  const adminRoleBadgeEl = document.getElementById('adminRoleBadge');
  if (adminRoleBadgeEl) {
    adminRoleBadgeEl.textContent = (user.role || 'ADMIN').toUpperCase();
    if (user.role === 'super_admin') {
      adminRoleBadgeEl.className = 'admin-pill badge-super';
    }
  }

  // Sidebar Mobile Toggle
  const mobileBtn = document.getElementById('mobileMenuBtn');
  const appSidebar = document.getElementById('appSidebar');
  const backdrop = document.getElementById('sidebarBackdrop');
  if (mobileBtn && appSidebar && backdrop) {
    mobileBtn.addEventListener('click', () => {
      appSidebar.classList.toggle('open');
      backdrop.classList.toggle('active');
    });
    backdrop.addEventListener('click', () => {
      appSidebar.classList.remove('open');
      backdrop.classList.remove('active');
    });
  }

  // Sidebar Collapse Button (Desktop)
  const collapseBtn = document.getElementById('sidebarCollapseBtn');
  const layout = document.querySelector('.dashboard-layout');
  if (collapseBtn && layout) {
    collapseBtn.addEventListener('click', () => {
      layout.classList.toggle('sidebar-collapsed');
    });
  }

  // Section Switcher
  window.showAdminSection = function (viewId, title, navId) {
    document.querySelectorAll('.dashboard-view').forEach(v => v.classList.remove('active'));
    document.querySelectorAll('.sidebar-nav .nav-item').forEach(b => b.classList.remove('active'));

    const targetView = document.getElementById(viewId);
    if (targetView) targetView.classList.add('active');

    const targetNav = document.getElementById(navId);
    if (targetNav) targetNav.classList.add('active');

    const titleEl = document.getElementById('adminPageTitle');
    const breadcrumbEl = document.getElementById('adminBreadcrumb');
    if (titleEl) titleEl.textContent = title;
    if (breadcrumbEl) breadcrumbEl.textContent = title;

    if (appSidebar && backdrop) {
      appSidebar.classList.remove('open');
      backdrop.classList.remove('active');
    }

    // Trigger Section Loaders
    if (viewId === 'adminOverviewView') {
      loadAdminMetrics();
    } else if (viewId === 'adminUsersView') {
      loadAdminUsers();
    } else if (viewId === 'adminCropsView') {
      loadAdminCrops();
    } else if (viewId === 'adminOrdersView') {
      loadAdminOrders();
    } else if (viewId === 'adminLogisticsView') {
      loadAdminFleet();
    } else if (viewId === 'adminCertificatesView') {
      loadAdminCertificates();
    } else if (viewId === 'adminInvoicesView') {
      loadAdminInvoices();
    } else if (viewId === 'adminSoilReportsView') {
      loadAdminSoilReports();
    } else if (viewId === 'adminFarmServicesView') {
      loadAdminFarmServices();
    } else if (viewId === 'adminComplaintsView') {
      loadAdminComplaints();
    } else if (viewId === 'adminAuditLogsView') {
      loadAdminAuditLogs();
    } else if (viewId === 'adminSettingsView') {
      loadAdminSettings();
    }
  };

  window.handleAdminLogout = function () {
    if (confirm('Log out of platform administration?')) {
      localStorage.clear();
      window.location.href = 'admin-login.html';
    }
  };

  // Helper for Auth Fetch
  async function adminFetch(endpoint, options = {}) {
    const headers = options.headers || {};
    headers['Authorization'] = `Bearer ${token}`;
    if (!headers['Content-Type'] && !(options.body instanceof FormData)) {
      headers['Content-Type'] = 'application/json';
    }
    return fetch(`${BASE_URL}${endpoint}`, { ...options, headers });
  }

  // ============================================================================
  // 1. OVERVIEW METRICS
  // ============================================================================
  async function loadAdminMetrics() {
    try {
      const res = await adminFetch('/admin/metrics');
      if (!res.ok) throw new Error('Failed to load platform metrics');
      const data = await res.json();

      document.getElementById('metricTotalUsers').textContent = data.users.total || 0;
      document.getElementById('metricUserBreakdown').textContent = 
        `${data.users.farmers || 0} Farmers · ${data.users.buyers || 0} Buyers`;
      
      document.getElementById('metricTotalDrivers').textContent = data.users.delivery_partners || 0;
      document.getElementById('metricActiveCrops').textContent = data.crops.active || 0;
      document.getElementById('metricFlaggedCrops').textContent = `${data.crops.flagged || 0} Flagged`;

      document.getElementById('metricTotalOrders').textContent = data.orders.total || 0;
      document.getElementById('metricCompletedOrders').textContent = `${data.orders.delivered || 0} Delivered`;

      document.getElementById('metricOpenComplaints').textContent = data.complaints.open || 0;
      document.getElementById('metricTotalGMV').textContent = `₹${Number(data.orders.total_gmv || 0).toLocaleString('en-IN')}`;

      // Render recent audit logs preview
      const tbody = document.querySelector('#recentAuditTable tbody');
      if (tbody && data.recent_audit_logs) {
        if (data.recent_audit_logs.length === 0) {
          tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; padding:15px;">No audit events recorded yet.</td></tr>';
        } else {
          tbody.innerHTML = data.recent_audit_logs.map(log => `
            <tr>
              <td>${new Date(log.created_at).toLocaleString('en-IN')}</td>
              <td><span class="audit-code">${escapeHtml(log.action)}</span></td>
              <td>${escapeHtml(log.resource_type)} ${log.resource_id ? '#' + log.resource_id : ''}</td>
              <td>${escapeHtml(log.user_name || 'System')} (${escapeHtml(log.user_role || 'system')})</td>
              <td><code>${escapeHtml(log.ip_address || '—')}</code></td>
            </tr>
          `).join('');
        }
      }
    } catch (err) {
      console.error('Error loading admin metrics:', err);
      showToast('Could not load overview metrics', 'error');
    }
  }

  // ============================================================================
  // 2. USER MANAGEMENT
  // ============================================================================
  let searchDebounceTimer = null;
  window.debounceAdminUsers = function () {
    clearTimeout(searchDebounceTimer);
    searchDebounceTimer = setTimeout(loadAdminUsers, 300);
  };

  async function loadAdminUsers() {
    const search = (document.getElementById('adminUserSearch')?.value || '').trim();
    const role = document.getElementById('adminUserRoleFilter')?.value || '';
    const status = document.getElementById('adminUserStatusFilter')?.value || '';

    const tbody = document.querySelector('#adminUsersTable tbody');
    if (!tbody) return;
    tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; padding:20px;">Fetching users...</td></tr>';

    try {
      const queryParams = new URLSearchParams({ search, role, status, limit: 50 });
      const res = await adminFetch(`/admin/users?${queryParams.toString()}`);
      if (!res.ok) throw new Error('Failed to fetch users');
      const data = await res.json();
      const users = Array.isArray(data) ? data : (data.users || []);

      if (users.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; padding:20px;">No matching users found.</td></tr>';
        return;
      }

      tbody.innerHTML = users.map(u => {
        const isSuspended = u.status === 'suspended';
        const isPending = u.status === 'pending_approval';
        const isFarmer = u.role === 'farmer';
        const isVerifiedFarmer = Boolean(u.is_verified || u.is_verified_farmer);
        return `
          <tr>
            <td>#${u.id}</td>
            <td>
              <strong>${escapeHtml(u.name)}</strong><br>
              <span style="font-size:0.8rem; color:var(--ink-soft);">${escapeHtml(u.email)}</span>
            </td>
            <td><span class="status-badge status-${escapeHtml(u.role)}">${escapeHtml(u.role)}</span></td>
            <td>
              <span class="status-badge ${isSuspended ? 'status-cancelled' : isPending ? 'status-pending' : 'status-delivered'}">
                ${escapeHtml(u.status || 'active')}
              </span>
            </td>
            <td>${escapeHtml(u.location || '—')}</td>
            <td>
              ${isFarmer ? (isVerifiedFarmer 
                ? '<span style="color:#15803D; font-weight:600;">✓ Verified</span>' 
                : '<span style="color:#B45309;">Unverified</span>') : '—'}
            </td>
            <td>${u.created_at ? new Date(u.created_at).toLocaleDateString('en-IN') : '—'}</td>
            <td>
              <div style="display:flex; gap:6px;">
                ${isFarmer ? `
                  <button class="btn-secondary btn-small" onclick="toggleFarmerVerification(${u.id}, ${isVerifiedFarmer})">
                    ${isVerifiedFarmer ? 'Revoke Verif' : 'Verify'}
                  </button>
                ` : ''}
                <button class="btn-${isSuspended || isPending ? 'primary' : 'secondary'} btn-small" onclick="toggleUserStatus(${u.id}, '${escapeHtml(u.status || 'active')}')">
                  ${isSuspended || isPending ? 'Activate' : 'Suspend'}
                </button>
              </div>
            </td>
          </tr>
        `;
      }).join('');
    } catch (err) {
      console.error(err);
      tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; color:#DC2626; padding:20px;">Failed to load users.</td></tr>';
    }
  }

  window.toggleFarmerVerification = async function (userId, isCurrentlyVerified) {
    const action = isCurrentlyVerified ? 'revoke verification for' : 'verify';
    if (!confirm(`Are you sure you want to ${action} this farmer?`)) return;

    try {
      const res = await adminFetch(`/admin/users/${userId}/verify-farmer`, {
        method: 'PUT',
        body: JSON.stringify({ is_verified: !isCurrentlyVerified })
      });
      const data = await res.json();
      if (res.ok) {
        showToast(data.message || 'Farmer verification status updated', 'success');
        loadAdminUsers();
      } else {
        showToast(data.error || 'Failed to update farmer', 'error');
      }
    } catch (err) {
      showToast('Server connection error', 'error');
    }
  };

  window.toggleUserStatus = async function (userId, currentStatus) {
    const nextStatus = (currentStatus === 'suspended' || currentStatus === 'pending_approval') ? 'active' : 'suspended';
    const reason = prompt(`Enter reason for marking user account ${nextStatus}:`, nextStatus === 'active' ? 'Approved / Activated by platform administrator' : 'Suspended by administrator');
    if (!reason) return;

    try {
      const res = await adminFetch(`/admin/users/${userId}/status`, {
        method: 'PUT',
        body: JSON.stringify({ status: nextStatus, reason })
      });
      const data = await res.json();
      if (res.ok) {
        showToast(data.message || 'User status updated', 'success');
        loadAdminUsers();
        if (typeof loadAdminFleet === 'function') loadAdminFleet();
      } else {
        showToast(data.error || 'Failed to update status', 'error');
      }
    } catch (err) {
      showToast('Server connection error', 'error');
    }
  };

  // ============================================================================
  // 3. CREATE DELIVERY PARTNER
  // ============================================================================
  const createDriverForm = document.getElementById('createDriverForm');
  if (createDriverForm) {
    createDriverForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = document.getElementById('btnCreateDriver');
      setLoading(btn, true);

      const payload = {
        name: document.getElementById('driverName').value.trim(),
        email: document.getElementById('driverRegEmail').value.trim(),
        phone: document.getElementById('driverPhone').value.trim(),
        password: document.getElementById('driverRegPassword').value,
        vehicle_type: document.getElementById('driverVehicleType').value,
        vehicle_number: document.getElementById('driverVehicleNumber').value.trim(),
        driving_license_number: document.getElementById('driverLicenseNumber').value.trim(),
        service_city: document.getElementById('driverServiceCity').value.trim()
      };

      try {
        const res = await adminFetch('/admin/create-delivery-partner', {
          method: 'POST',
          body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (res.ok) {
          showToast('Delivery Partner account created successfully!', 'success');
          createDriverForm.reset();
          showAdminSection('adminLogisticsView', 'Delivery Fleet', 'navAdminLogistics');
        } else {
          showToast(data.error || 'Creation failed', 'error');
        }
      } catch (err) {
        showToast('Connection failed', 'error');
      } finally {
        setLoading(btn, false);
      }
    });
  }

  // ============================================================================
  // 4. CROP MODERATION
  // ============================================================================
  async function loadAdminCrops() {
    const status = document.getElementById('adminCropStatusFilter')?.value || '';
    const tbody = document.querySelector('#adminCropsTable tbody');
    if (!tbody) return;
    tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; padding:20px;">Fetching crops...</td></tr>';

    try {
      const res = await adminFetch(`/admin/crops?status=${status}`);
      if (!res.ok) throw new Error('Failed to fetch crops');
      const data = await res.json();
      const crops = Array.isArray(data) ? data : (data.crops || []);

      if (crops.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; padding:20px;">No crops listed.</td></tr>';
        return;
      }

      tbody.innerHTML = crops.map(c => `
        <tr>
          <td>#${c.id}</td>
          <td><strong>${escapeHtml(c.crop_name || c.name || 'Produce')}</strong></td>
          <td>${escapeHtml(c.farmer_name || 'Farmer #' + c.farmer_id)}</td>
          <td><span class="category-badge">${escapeHtml(c.category || 'Produce')}</span></td>
          <td>₹${c.price_per_kg ?? c.price ?? 0} / ${escapeHtml(c.unit || 'kg')}</td>
          <td>${c.quantity_available ?? c.quantity ?? 0} ${escapeHtml(c.unit || 'kg')}</td>
          <td>
            <span class="status-badge ${c.moderation_status === 'suspended' ? 'status-cancelled' : c.moderation_status === 'flagged' ? 'status-pending' : 'status-delivered'}">
              ${escapeHtml(c.moderation_status || 'active')}
            </span>
          </td>
          <td>
            <div style="display:flex; gap:6px;">
              ${c.moderation_status !== 'active' ? `
                <button class="btn-primary btn-small" onclick="updateCropModeration(${c.id}, 'active')">Approve</button>
              ` : ''}
              ${c.moderation_status !== 'flagged' ? `
                <button class="btn-secondary btn-small" onclick="updateCropModeration(${c.id}, 'flagged')">Flag</button>
              ` : ''}
              ${c.moderation_status !== 'suspended' ? `
                <button class="btn-secondary btn-small" style="color:#DC2626;" onclick="updateCropModeration(${c.id}, 'suspended')">Suspend</button>
              ` : ''}
            </div>
          </td>
        </tr>
      `).join('');
    } catch (err) {
      console.error(err);
      tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; color:#DC2626; padding:20px;">Failed to load crops.</td></tr>';
    }
  }

  window.updateCropModeration = async function (cropId, status) {
    const reason = prompt(`Enter reason for setting crop moderation status to ${status}:`, status === 'active' ? 'Reviewed and approved' : 'Inspection required');
    if (!reason) return;

    try {
      const res = await adminFetch(`/admin/crops/${cropId}/moderation`, {
        method: 'PUT',
        body: JSON.stringify({ status, reason })
      });
      const data = await res.json();
      if (res.ok) {
        showToast(data.message || 'Crop moderation updated', 'success');
        loadAdminCrops();
      } else {
        showToast(data.error || 'Failed to moderate crop', 'error');
      }
    } catch (err) {
      showToast('Connection failed', 'error');
    }
  };

  // ============================================================================
  // 5. ORDERS & OVERRIDE
  // ============================================================================
  async function loadAdminOrders() {
    const status = document.getElementById('adminOrderStatusFilter')?.value || '';
    const tbody = document.querySelector('#adminOrdersTable tbody');
    if (!tbody) return;
    tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; padding:20px;">Fetching orders...</td></tr>';

    try {
      const res = await adminFetch(`/admin/orders?status=${status}`);
      if (!res.ok) throw new Error('Failed to fetch orders');
      const data = await res.json();
      const orders = Array.isArray(data) ? data : (data.orders || []);

      if (orders.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; padding:20px;">No orders found.</td></tr>';
        return;
      }

      tbody.innerHTML = orders.map(o => `
        <tr>
          <td><strong>#ORD-${o.id}</strong></td>
          <td>${escapeHtml(o.buyer_name || 'Buyer #' + o.buyer_id)}</td>
          <td>${escapeHtml(o.farmer_name || 'Farmer #' + o.farmer_id)}</td>
          <td>${escapeHtml(o.crop_name || 'Crop')} (${o.quantity} kg)</td>
          <td><strong>₹${Number(o.total_price || 0).toLocaleString('en-IN')}</strong></td>
          <td><span class="status-badge status-${o.status}">${escapeHtml(o.status)}</span></td>
          <td>${o.delivery_partner_name ? escapeHtml(o.delivery_partner_name) : '<em style="color:#8A9A90;">Unassigned</em>'}</td>
          <td>
            <div style="display:flex; gap:6px;">
              <button class="btn-secondary btn-small" onclick="openOverrideModal(${o.id}, '${o.status}')">Override</button>
              ${!o.delivery_partner_name && o.status !== 'cancelled' && o.status !== 'delivered' ? `
                <button class="btn-primary btn-small" onclick="openAssignDriverModal(${o.id})">Assign Driver</button>
              ` : ''}
            </div>
          </td>
        </tr>
      `).join('');
    } catch (err) {
      console.error(err);
      tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; color:#DC2626; padding:20px;">Failed to load orders.</td></tr>';
    }
  }

  window.openOverrideModal = function (orderId, currentStatus) {
    document.getElementById('overrideOrderId').value = orderId;
    document.getElementById('overrideNewStatus').value = currentStatus;
    document.getElementById('overrideReason').value = '';
    const modal = document.getElementById('orderOverrideModal');
    if (modal) modal.style.display = 'flex';
  };

  window.closeOverrideModal = function () {
    const modal = document.getElementById('orderOverrideModal');
    if (modal) modal.style.display = 'none';
  };

  window.submitOrderOverride = async function () {
    const orderId = document.getElementById('overrideOrderId').value;
    const newStatus = document.getElementById('overrideNewStatus').value;
    const reason = document.getElementById('overrideReason').value.trim();

    if (!reason) {
      alert('Administrative justification is required for order status overrides.');
      return;
    }

    const btn = document.getElementById('btnSubmitOverride');
    setLoading(btn, true);

    try {
      const res = await adminFetch(`/admin/orders/${orderId}/override`, {
        method: 'PUT',
        body: JSON.stringify({ status: newStatus, reason })
      });
      const data = await res.json();
      if (res.ok) {
        showToast('Order status overridden successfully and logged to audit trail.', 'success');
        closeOverrideModal();
        loadAdminOrders();
      } else {
        showToast(data.error || 'Override failed', 'error');
      }
    } catch (err) {
      showToast('Connection failed', 'error');
    } finally {
      setLoading(btn, false);
    }
  };

  // Driver Assignment
  window.openAssignDriverModal = async function (orderId) {
    document.getElementById('assignDriverOrderId').value = orderId;
    const select = document.getElementById('selectDeliveryPartner');
    select.innerHTML = '<option value="">Loading partners...</option>';
    const modal = document.getElementById('assignDriverModal');
    if (modal) modal.style.display = 'flex';

    try {
      const res = await adminFetch('/admin/users?role=delivery_partner&status=active');
      const data = await res.json();
      const partners = Array.isArray(data) ? data : (data.users || []);
      if (partners.length === 0) {
        select.innerHTML = '<option value="">No active delivery partners registered</option>';
      } else {
        select.innerHTML = '<option value="">Select a delivery partner</option>' + partners.map(p => `
          <option value="${p.id}">${escapeHtml(p.name)} (${escapeHtml(p.location || 'Fleet')})</option>
        `).join('');
      }
    } catch (err) {
      select.innerHTML = '<option value="">Failed to load partners</option>';
    }
  };

  window.closeAssignDriverModal = function () {
    const modal = document.getElementById('assignDriverModal');
    if (modal) modal.style.display = 'none';
  };

  window.submitDriverAssignment = async function () {
    const orderId = document.getElementById('assignDriverOrderId').value;
    const partnerId = document.getElementById('selectDeliveryPartner').value;
    if (!partnerId) {
      alert('Please choose a delivery partner.');
      return;
    }

    try {
      const res = await adminFetch('/delivery/assign', {
        method: 'POST',
        body: JSON.stringify({ order_id: orderId, delivery_partner_id: partnerId })
      });
      const data = await res.json();
      if (res.ok) {
        showToast('Delivery partner assigned to shipment!', 'success');
        closeAssignDriverModal();
        loadAdminOrders();
      } else {
        showToast(data.error || 'Assignment failed', 'error');
      }
    } catch (err) {
      showToast('Connection failed', 'error');
    }
  };

  // ============================================================================
  // 6. DELIVERY FLEET
  // ============================================================================
  async function loadAdminFleet() {
    const tbody = document.querySelector('#adminFleetTable tbody');
    if (!tbody) return;
    tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; padding:20px;">Fetching fleet partners...</td></tr>';

    try {
      const res = await adminFetch('/delivery/partners');
      const data = await res.json();
      const drivers = Array.isArray(data) ? data : (data.partners || data.users || []);

      if (drivers.length === 0) {
        tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; padding:20px;">No delivery partners created yet. Click "+ Add Delivery Partner" above.</td></tr>';
        return;
      }

      tbody.innerHTML = drivers.map(d => {
        const st = (d.status || 'active').toLowerCase();
        const isSuspendedOrPending = st === 'suspended' || st === 'pending_approval';
        const statusCls = st === 'active' ? 'status-delivered' : st === 'suspended' ? 'status-cancelled' : 'status-pending';
        return `
        <tr>
          <td>#${d.id}</td>
          <td><strong>${escapeHtml(d.name)}</strong><br><small style="color:var(--ink-soft);">${escapeHtml(d.email || '')}</small></td>
          <td>${escapeHtml(d.phone || '—')}</td>
          <td>${escapeHtml(d.vehicle_type || 'Vehicle')} (${escapeHtml(d.vehicle_number || '—')})</td>
          <td><code>${escapeHtml(d.license_number || d.driving_license_number || '—')}</code></td>
          <td>${escapeHtml(d.operating_district || d.service_city || d.location || 'General')}</td>
          <td><span class="status-badge ${statusCls}">${escapeHtml(st)}</span></td>
          <td>
            <span class="status-badge ${d.is_sharing_location ? 'status-delivered' : 'status-pending'}">
              ${d.is_sharing_location ? '● Live Sharing' : 'Offline'}
            </span>
          </td>
          <td>${d.completed_deliveries || 0} / ${d.total_assignments || 0}</td>
          <td>
            <button class="btn-${isSuspendedOrPending ? 'primary' : 'secondary'} btn-small" onclick="toggleUserStatus(${d.id}, '${escapeHtml(st)}')">
              ${isSuspendedOrPending ? 'Activate' : 'Suspend'}
            </button>
          </td>
        </tr>
      `;
      }).join('');
    } catch (err) {
      tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; color:#DC2626; padding:20px;">Failed to load fleet.</td></tr>';
    }
  }

  // ============================================================================
  // 7. CERTIFICATES REVIEW
  // ============================================================================
  window.loadAdminCertificates = async function () {
    const tbody = document.querySelector('#adminCertsTable tbody');
    if (!tbody) return;
    tbody.innerHTML = '<tr><td colspan="9" style="text-align:center; padding:20px;">Loading certificates...</td></tr>';

    try {
      const res = await adminFetch('/certificates/pending?status=all');
      const data = await res.json();
      const certs = data.certificates || [];

      if (certs.length === 0) {
        tbody.innerHTML = '<tr><td colspan="9" style="text-align:center; padding:20px;">No certificate submissions at this time.</td></tr>';
        return;
      }

      tbody.innerHTML = certs.map(c => {
        const st = (c.verification_status || 'pending').toLowerCase();
        const isDemo = Boolean(c.is_demo) || String(c.certificate_number || '').toUpperCase().startsWith('DEMO-') || String(c.issuing_authority || '').toUpperCase().includes('DEMO PLACEHOLDER');
        const stDisplay = st === 'pending' ? 'Pending Review' : st.replace(/_/g, ' ');
        const badgeCls = st === 'verified' ? 'status-active' : (st === 'rejected' || st === 'expired' ? 'status-rejected' : 'status-pending');
        const certFileLabel = c.document_name || `certificate-${c.id}.pdf`;
        const docBtn = c.has_document
          ? `<div style="display:flex; gap:4px; flex-wrap:wrap;">
               <button class="btn-secondary btn-small" onclick="previewAdminCertDoc(${c.id}, '${escapeHtml(certFileLabel)}')">Preview</button>
               <button class="btn-secondary btn-small" onclick="downloadAdminCertDoc(${c.id}, '${escapeHtml(certFileLabel)}')">⬇ PDF</button>
             </div>`
          : (c.external_url
            ? `<a href="${escapeHtml(c.external_url)}" target="_blank" class="nav-link">View Doc ↗</a>`
            : 'No file');
        return `
          <tr>
            <td>#${c.id}</td>
            <td>${escapeHtml(c.farmer_name || 'Farmer #' + c.farmer_id)}</td>
            <td>
              <strong>${escapeHtml(c.certificate_type)}</strong>
              ${isDemo ? `<br><span style="font-size:10px; background:#FEF3C7; color:#92400E; padding:1px 6px; border-radius:999px; font-weight:700;">DEMO ONLY</span>` : ''}
            </td>
            <td>${escapeHtml(c.issuing_authority || '—')}</td>
            <td><code>${escapeHtml(c.certificate_number || '—')}</code></td>
            <td>${c.expiry_date ? new Date(c.expiry_date).toLocaleDateString('en-IN') : 'No Expiry'}</td>
            <td>${docBtn}</td>
            <td>
              <span class="status-badge ${badgeCls}">${escapeHtml(stDisplay)}</span>
              ${c.rejection_reason ? `<br><small style="color:#DC2626;">${escapeHtml(c.rejection_reason)}</small>` : ''}
              ${c.additional_info_request ? `<br><small style="color:#B45309;">Info: ${escapeHtml(c.additional_info_request)}</small>` : ''}
            </td>
            <td>
              <div style="display:flex; gap:6px; flex-wrap:wrap;">
                ${isDemo
                  ? `<span style="font-size:11px; color:#92400E; font-weight:600;">Demo sample (cannot verify)</span>`
                  : `<button class="btn-primary btn-small" onclick="reviewCertificate(${c.id}, 'verified')">Verify</button>`}
                <button class="btn-secondary btn-small" onclick="reviewCertificate(${c.id}, 'under_review')">Request Info</button>
                <button class="btn-secondary btn-small" style="color:#DC2626;" onclick="reviewCertificate(${c.id}, 'rejected')">Reject</button>
              </div>
            </td>
          </tr>
        `;
      }).join('');
    } catch (err) {
      tbody.innerHTML = '<tr><td colspan="9" style="text-align:center; color:#DC2626; padding:20px;">Failed to load certificates.</td></tr>';
    }
  };
  const loadAdminCertificates = window.loadAdminCertificates;

  window.previewAdminCertDoc = async function (certId, filename) {
    try {
      await previewAuthenticatedFile(`${BASE_URL}/certificates/${certId}/download`, filename, token);
    } catch (err) {
      showToast(err.message || 'Could not preview certificate document', 'error');
    }
  };

  window.downloadAdminCertDoc = async function (certId, filename) {
    try {
      await downloadAuthenticatedFile(`${BASE_URL}/certificates/${certId}/download`, filename, token);
    } catch (err) {
      showToast(err.message || 'Could not download certificate document', 'error');
    }
  };

  window.reviewCertificate = async function (certId, status) {
    let payload = { status };
    if (status === 'rejected') {
      const reason = prompt('Provide formal rejection reason (required):', 'Document illegible or could not be verified');
      if (!reason || !reason.trim()) return;
      payload.rejection_reason = reason.trim();
    } else if (status === 'under_review') {
      const infoReq = prompt('What additional information should the farmer provide?', 'Please upload a clearer scan or registration proof');
      if (!infoReq || !infoReq.trim()) return;
      payload.additional_info_request = infoReq.trim();
    } else {
      const notes = prompt('Verification notes (optional):', 'Verified against issuing authority records');
      if (notes === null) return;
      payload.verification_notes = notes;
    }

    try {
      const res = await adminFetch(`/certificates/${certId}/review`, {
        method: 'PUT',
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (res.ok) {
        showToast(`Certificate updated to ${status}!`, 'success');
        loadAdminCertificates();
      } else {
        showToast(data.error || 'Failed to review certificate', 'error');
      }
    } catch (err) {
      showToast('Connection failed', 'error');
    }
  };

  // ============================================================================
  // 7B. PLATFORM INVOICES & BILLING
  // ============================================================================
  window.loadAdminInvoices = async function () {
    const tbody = document.querySelector('#adminInvoicesTable tbody');
    if (!tbody) return;
    tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; padding:20px;">Loading platform invoices...</td></tr>';

    try {
      const q = document.getElementById('adminInvSearch')?.value?.trim() || '';
      const payment_status = document.getElementById('adminInvStatus')?.value || '';
      const start_date = document.getElementById('adminInvStart')?.value || '';
      const end_date = document.getElementById('adminInvEnd')?.value || '';

      const params = new URLSearchParams();
      if (q) params.set('q', q);
      if (payment_status) params.set('payment_status', payment_status);
      if (start_date) params.set('start_date', start_date);
      if (end_date) params.set('end_date', end_date);

      const res = await adminFetch(`/invoices/admin/all?${params.toString()}`);
      const data = await res.json();
      const invoices = data.invoices || [];

      if (invoices.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; padding:20px;">No invoices match your filter criteria.</td></tr>';
        return;
      }

      tbody.innerHTML = invoices.map(inv => {
        const payStatus = (inv.payment_status || 'pending').toLowerCase();
        const cls = payStatus === 'completed' ? 'status-active' : (payStatus === 'cancelled' || payStatus === 'refunded' ? 'status-rejected' : 'status-pending');
        return `
          <tr>
            <td><strong>${escapeHtml(inv.invoice_number)}</strong></td>
            <td>Order #${inv.order_id}<br><small style="color:var(--ink-muted);">${new Date(inv.invoice_date).toLocaleDateString('en-IN')}</small></td>
            <td>${escapeHtml(inv.buyer_name || 'Buyer #' + inv.buyer_id)}</td>
            <td>${escapeHtml(inv.farmer_name || 'Farmer #' + inv.farmer_id)}</td>
            <td>${escapeHtml(inv.crop_name || 'Produce')}<br><small style="color:var(--ink-muted);">${inv.quantity || '-'} kg</small></td>
            <td><strong>₹${Number(inv.total_amount || 0).toFixed(2)}</strong><br><small style="color:var(--ink-muted);">Fee ₹${Number(inv.platform_fee || 0).toFixed(2)}</small></td>
            <td><span class="status-badge ${cls}">${escapeHtml(payStatus)}</span></td>
            <td>
              <div style="display:flex; gap:6px;">
                <button class="btn-primary btn-small" onclick="downloadAdminInvoicePdf(${inv.id}, '${escapeHtml(inv.invoice_number)}')">⬇ PDF</button>
                <button class="btn-secondary btn-small" onclick="viewAdminInvoiceHtml(${inv.id})">Inspect</button>
              </div>
            </td>
          </tr>
        `;
      }).join('');
    } catch (err) {
      tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; color:#DC2626; padding:20px;">Failed to load invoices.</td></tr>';
    }
  };

  window.downloadAdminInvoicePdf = async function (invoiceId, invoiceNumber) {
    try {
      await downloadAuthenticatedFile(`${BASE_URL}/invoices/${invoiceId}/pdf`, `${invoiceNumber || 'invoice-' + invoiceId}.pdf`, token);
    } catch (err) {
      showToast(err.message || 'Could not download PDF', 'error');
    }
  };

  window.viewAdminInvoiceHtml = async function (invoiceId) {
    try {
      await openAuthenticatedHtml(`${BASE_URL}/invoices/${invoiceId}/print`, token);
    } catch (err) {
      showToast(err.message || 'Could not inspect invoice', 'error');
    }
  };

  // ============================================================================
  // 7C. SOIL LAB REPORTS VERIFICATION
  // ============================================================================
  window.loadAdminSoilReports = async function () {
    const tbody = document.querySelector('#adminSoilReportsTable tbody');
    if (!tbody) return;
    tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; padding:20px;">Loading soil test reports...</td></tr>';

    try {
      const status = document.getElementById('adminSoilStatusFilter')?.value || '';
      const qs = status ? `?status=${encodeURIComponent(status)}` : '';
      const res = await adminFetch(`/soil-health/lab-reports/pending${qs}`);
      const data = await res.json();
      const reports = data.reports || [];

      if (reports.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; padding:20px;">No soil test reports found for this filter.</td></tr>';
        return;
      }

      tbody.innerHTML = reports.map(r => {
        const vals = [
          r.ph != null ? `pH: ${r.ph}` : null,
          r.nitrogen != null ? `N: ${r.nitrogen}` : null,
          r.phosphorus != null ? `P: ${r.phosphorus}` : null,
          r.potassium != null ? `K: ${r.potassium}` : null,
          r.organic_carbon != null ? `OC: ${r.organic_carbon}%` : null,
          r.electrical_conductivity != null ? `EC: ${r.electrical_conductivity}` : null,
          r.soil_texture ? `Texture: ${r.soil_texture}` : null
        ].filter(Boolean).join(' · ') || 'Document-only submission';

        const st = (r.status || 'uploaded').toLowerCase();
        const isDemo = Boolean(r.is_demo) || String(r.report_number || '').toUpperCase().startsWith('DEMO-') || String(r.lab_name || '').toLowerCase().includes('fictional');
        const badgeCls = st === 'verified' ? 'status-active' : (st === 'rejected' ? 'status-rejected' : 'status-pending');
        const soilLabel = r.document_name || r.report_number || `soil-report-${r.id}.pdf`;
        const docBtn = r.has_document
          ? `<div style="display:flex; gap:4px; flex-wrap:wrap;">
               <button class="btn-secondary btn-small" onclick="previewAdminSoilDoc(${r.id}, '${escapeHtml(soilLabel)}')">Preview</button>
               <button class="btn-secondary btn-small" onclick="downloadAdminSoilDoc(${r.id}, '${escapeHtml(soilLabel)}')">⬇ PDF</button>
             </div>`
          : (r.external_url ? `<a href="${escapeHtml(r.external_url)}" target="_blank" class="nav-link">Open Link ↗</a>` : 'No file');

        return `
          <tr>
            <td>#${r.id}</td>
            <td>${escapeHtml(r.farmer_name || 'Farmer #' + r.farmer_id)}</td>
            <td>
              <strong>${escapeHtml(r.lab_name || 'Lab')}</strong>
              ${isDemo ? `<br><span style="font-size:10px; background:#FEF3C7; color:#92400E; padding:1px 6px; border-radius:999px; font-weight:700;">DEMO ONLY</span>` : ''}
              <br><small style="color:var(--ink-muted);">${escapeHtml(r.farm_location || 'Farm')}</small>
            </td>
            <td>Sample: ${r.sample_date ? new Date(r.sample_date).toLocaleDateString('en-IN') : '—'}<br><small>Report: ${r.testing_date ? new Date(r.testing_date).toLocaleDateString('en-IN') : '—'}</small><br><small>Uploaded: ${r.created_at ? new Date(r.created_at).toLocaleDateString('en-IN') : '—'}</small></td>
            <td style="max-width:220px; font-size:12px;">${escapeHtml(vals)}</td>
            <td>${docBtn}</td>
            <td><span class="status-badge ${badgeCls}">${escapeHtml(st)}</span></td>
            <td>
              <div style="display:flex; gap:6px; flex-wrap:wrap;">
                <button class="btn-primary btn-small" onclick="reviewAdminSoilReport(${r.id}, 'verified')">Verify</button>
                <button class="btn-secondary btn-small" style="color:#DC2626;" onclick="reviewAdminSoilReport(${r.id}, 'rejected')">Reject</button>
              </div>
            </td>
          </tr>
        `;
      }).join('');
    } catch (err) {
      tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; color:#DC2626; padding:20px;">Failed to load soil reports.</td></tr>';
    }
  };

  window.previewAdminSoilDoc = async function (reportId, filename) {
    try {
      await previewAuthenticatedFile(`${BASE_URL}/soil-health/lab-reports/${reportId}/download`, filename, token);
    } catch (err) {
      showToast(err.message || 'Could not preview soil report', 'error');
    }
  };

  window.downloadAdminSoilDoc = async function (reportId, filename) {
    try {
      await downloadAuthenticatedFile(`${BASE_URL}/soil-health/lab-reports/${reportId}/download`, filename, token);
    } catch (err) {
      showToast(err.message || 'Could not download soil report', 'error');
    }
  };

  window.reviewAdminSoilReport = async function (reportId, status) {
    const admin_notes = prompt(`Provide review notes for ${status}:`, status === 'verified' ? 'Verified soil laboratory metrics' : 'Report unreadable or incomplete');
    if (admin_notes === null) return;
    if (status === 'rejected' && !admin_notes.trim()) {
      showToast('Please enter a reason when rejecting a soil report.', 'error');
      return;
    }

    try {
      const res = await adminFetch(`/soil-health/lab-reports/${reportId}/verify`, {
        method: 'PUT',
        body: JSON.stringify({ status, admin_notes })
      });
      const data = await res.json();
      if (res.ok) {
        showToast(`Soil report marked as ${status}.`, 'success');
        loadAdminSoilReports();
      } else {
        showToast(data.error || 'Failed to update soil report', 'error');
      }
    } catch (err) {
      showToast('Connection failed', 'error');
    }
  };

  // ============================================================================
  // 7D. FARM SERVICES & BOOKING REQUESTS MANAGEMENT
  // ============================================================================
  window.loadAdminFarmServices = async function () {
    const svcBody = document.querySelector('#adminServicesListTable tbody');
    const bkBody = document.querySelector('#adminServiceBookingsTable tbody');
    if (svcBody) svcBody.innerHTML = '<tr><td colspan="8" style="text-align:center; padding:20px;">Loading services...</td></tr>';
    if (bkBody) bkBody.innerHTML = '<tr><td colspan="8" style="text-align:center; padding:20px;">Loading booking requests...</td></tr>';

    try {
      const [svcRes, bkRes] = await Promise.all([
        adminFetch('/farm-services/admin/all'),
        adminFetch('/farm-services/bookings/all')
      ]);
      const svcData = await svcRes.json();
      const bkData = await bkRes.json();

      const services = svcData.services || [];
      const providers = svcData.providers || [];
      const bookings = bkData.bookings || [];

      const provSelect = document.getElementById('admExtraSvcProviderId');
      if (provSelect) {
        provSelect.innerHTML = providers.length > 0
          ? providers.map(p => `<option value="${p.id}">${escapeHtml(p.provider_name)} (${p.is_demo || !p.is_verified ? 'DEMO ONLY' : 'Verified'})</option>`).join('')
          : '<option value="">No providers added yet</option>';
      }

      if (svcBody) {
        if (services.length === 0) {
          svcBody.innerHTML = '<tr><td colspan="8" style="text-align:center; padding:20px;">No service listings registered yet. Add authentic or demo-only providers using the form above.</td></tr>';
        } else {
          svcBody.innerHTML = services.map(s => {
            const isDemo = Boolean(s.provider_demo) || !s.provider_verified;
            return `
            <tr>
              <td>#${s.id}</td>
              <td>
                <strong>${escapeHtml(s.provider_name)}</strong>
                ${isDemo ? `<br><span style="font-size:10px; background:#FEF3C7; color:#92400E; padding:1px 6px; border-radius:999px; font-weight:700;">DEMO ONLY (Unverified)</span>` : `<br><span style="font-size:10px; background:#DEF7EC; color:#03543F; padding:1px 6px; border-radius:999px; font-weight:700;">✓ Verified Business</span>`}
                <br><small style="color:var(--ink-muted);">${escapeHtml(s.contact_phone || 'No phone configured')}</small>
              </td>
              <td><span class="status-badge status-pending">${escapeHtml(s.service_group === 'cold_chain' ? 'Cold-Chain' : 'Equipment')}</span><br><small>${escapeHtml(s.category || s.service_type || '')}</small></td>
              <td><strong>${escapeHtml(s.title || s.service_title)}</strong></td>
              <td>${escapeHtml(s.location || s.district || '—')}${s.capacity ? `<br><small>Cap: ${escapeHtml(s.capacity)}</small>` : ''}</td>
              <td>${Number(s.price || 0) > 0 ? `₹${Number(s.price).toFixed(0)} / ${escapeHtml(s.pricing_unit || 'unit')}` : 'Quote required'}</td>
              <td><span class="status-badge ${s.is_active && s.provider_active ? 'status-active' : 'status-rejected'}">${s.is_active && s.provider_active ? 'Active' : 'Inactive'}</span></td>
              <td>
                <div style="display:flex; gap:6px; flex-wrap:wrap;">
                  <button class="btn-secondary btn-small" onclick="toggleAdminServiceAvailability(${s.id}, ${s.is_active ? 'false' : 'true'})">${s.is_active ? 'Pause' : 'Activate'}</button>
                  <button class="btn-secondary btn-small" onclick="toggleAdminProviderActive(${s.provider_id}, ${s.provider_active ? 'false' : 'true'})">${s.provider_active ? 'Disable Provider' : 'Enable Provider'}</button>
                </div>
              </td>
            </tr>
          `;
          }).join('');
        }
      }

      if (bkBody) {
        if (bookings.length === 0) {
          bkBody.innerHTML = '<tr><td colspan="8" style="text-align:center; padding:20px;">No farmer service booking requests yet.</td></tr>';
        } else {
          const allowed = ['submitted', 'under_review', 'accepted', 'rejected', 'completed'];
          bkBody.innerHTML = bookings.map(b => `
            <tr>
              <td>#${b.id}</td>
              <td>${escapeHtml(b.farmer_name || 'Farmer #' + b.farmer_id)}<br><small>${escapeHtml(b.farmer_email || '')}</small></td>
              <td><strong>${escapeHtml(b.service_title || 'Service #' + b.service_id)}</strong><br><small>${escapeHtml(b.provider_name || '')}</small></td>
              <td>${b.booking_date ? new Date(b.booking_date).toLocaleDateString('en-IN') : '—'}</td>
              <td>${escapeHtml(b.farm_location || '—')}${b.quantity_needed ? `<br><small>Qty/Cap: ${escapeHtml(b.quantity_needed)}</small>` : ''}</td>
              <td style="max-width:200px; font-size:12px;">${escapeHtml(b.notes || '—')}</td>
              <td><span class="status-badge status-pending">${escapeHtml(b.status)}</span></td>
              <td>
                <select class="fd-select" style="padding:5px 8px; font-size:12px;" onchange="updateAdminBookingStatus(${b.id}, this.value)">
                  ${allowed.map(st => `<option value="${st}" ${st === b.status ? 'selected' : ''}>${st.replace('_', ' ')}</option>`).join('')}
                </select>
              </td>
            </tr>
          `).join('');
        }
      }
    } catch (err) {
      if (svcBody) svcBody.innerHTML = '<tr><td colspan="8" style="text-align:center; color:#DC2626; padding:20px;">Failed to load farm services.</td></tr>';
    }
  };

  window.handleAdminAddFarmService = async function (e) {
    e.preventDefault();
    const isDemo = Boolean(document.getElementById('admSvcIsDemo')?.checked);
    const payload = {
      provider_name: document.getElementById('admSvcProviderName').value.trim(),
      service_group: document.getElementById('admSvcGroup').value,
      category: document.getElementById('admSvcCategory').value.trim(),
      service_title: document.getElementById('admSvcTitle').value.trim() || null,
      district: document.getElementById('admSvcDistrict').value.trim() || null,
      location: document.getElementById('admSvcLocation').value.trim() || null,
      contact_phone: document.getElementById('admSvcPhone').value.trim() || null,
      price: parseFloat(document.getElementById('admSvcPrice').value) || 0,
      pricing_unit: document.getElementById('admSvcUnit').value.trim() || 'Quote required',
      capacity: document.getElementById('admSvcCapacity').value.trim() || null,
      description: document.getElementById('admSvcDesc').value.trim() || null,
      is_demo: isDemo,
      is_verified: !isDemo
    };
    try {
      const res = await adminFetch('/farm-services/admin/providers', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (res.ok) {
        showToast(isDemo ? 'Demo service listing added (marked DEMO ONLY — unverified).' : 'Farm service added successfully!', 'success');
        document.getElementById('adminAddServiceForm').reset();
        loadAdminFarmServices();
      } else {
        showToast(data.error || 'Could not add farm service', 'error');
      }
    } catch (err) {
      showToast('Network error adding service', 'error');
    }
  };

  window.handleAdminAddExtraService = async function (e) {
    e.preventDefault();
    const provider_id = parseInt(document.getElementById('admExtraSvcProviderId').value, 10);
    if (!provider_id) {
      showToast('Please select an existing provider first.', 'error');
      return;
    }
    const payload = {
      provider_id,
      service_group: document.getElementById('admExtraSvcGroup').value,
      title: document.getElementById('admExtraSvcTitle').value.trim(),
      location: document.getElementById('admExtraSvcLocation').value.trim() || null,
      description: document.getElementById('admExtraSvcDesc').value.trim() || null
    };
    try {
      const res = await adminFetch('/farm-services/admin/services', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (res.ok) {
        showToast('Service attached to provider!', 'success');
        document.getElementById('adminAddExtraServiceForm').reset();
        loadAdminFarmServices();
      } else {
        showToast(data.error || 'Could not add service', 'error');
      }
    } catch (err) {
      showToast('Network error adding service', 'error');
    }
  };

  window.toggleAdminServiceAvailability = async function (serviceId, nextAvail) {
    try {
      const res = await adminFetch(`/farm-services/admin/services/${serviceId}`, {
        method: 'PUT',
        body: JSON.stringify({ is_active: nextAvail })
      });
      if (res.ok) {
        showToast('Service availability updated', 'success');
        loadAdminFarmServices();
      } else {
        showToast('Failed to update service', 'error');
      }
    } catch (err) {
      showToast('Connection failed', 'error');
    }
  };

  window.toggleAdminProviderActive = async function (providerId, nextActive) {
    try {
      const res = await adminFetch(`/farm-services/admin/providers/${providerId}`, {
        method: 'PUT',
        body: JSON.stringify({ is_active: nextActive })
      });
      if (res.ok) {
        showToast('Provider status updated', 'success');
        loadAdminFarmServices();
      } else {
        showToast('Failed to update provider', 'error');
      }
    } catch (err) {
      showToast('Connection failed', 'error');
    }
  };

  window.updateAdminBookingStatus = async function (bookingId, status) {
    try {
      const res = await adminFetch(`/farm-services/bookings/${bookingId}/status`, {
        method: 'PUT',
        body: JSON.stringify({ status })
      });
      const data = await res.json();
      if (res.ok) {
        showToast(`Booking #${bookingId} marked ${status}.`, 'success');
        loadAdminFarmServices();
      } else {
        showToast(data.error || 'Failed to update booking status', 'error');
      }
    } catch (err) {
      showToast('Connection failed', 'error');
    }
  };

  // ============================================================================
  // 8. COMPLAINTS & DISPUTES
  // ============================================================================
  async function loadAdminComplaints() {
    const tbody = document.querySelector('#adminComplaintsTable tbody');
    if (!tbody) return;
    tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; padding:20px;">Loading dispute tickets...</td></tr>';

    try {
      const res = await adminFetch('/complaints/admin/all');
      const data = await res.json();
      const complaints = data.complaints || [];

      if (complaints.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; padding:20px;">No open dispute tickets.</td></tr>';
        return;
      }

      tbody.innerHTML = complaints.map(c => `
        <tr>
          <td><strong>#TKT-${c.id}</strong></td>
          <td>${escapeHtml(c.user_name || 'User #' + c.user_id)}</td>
          <td>${c.order_id ? `#ORD-${c.order_id}` : 'General'}</td>
          <td><span class="category-badge">${escapeHtml(c.category)}</span></td>
          <td>
            <strong>${escapeHtml(c.subject)}</strong><br>
            <span style="font-size:0.85rem; color:var(--ink-soft);">${escapeHtml(c.description)}</span>
          </td>
          <td><span class="status-badge status-${c.status}">${escapeHtml(c.status)}</span></td>
          <td>${escapeHtml(c.resolution_notes || 'Pending investigation')}</td>
          <td>
            ${c.status !== 'resolved' && c.status !== 'dismissed' ? `
              <button class="btn-primary btn-small" onclick="openResolveModal(${c.id})">Resolve</button>
            ` : '<span style="color:#15803D; font-size:0.85rem;">Completed</span>'}
          </td>
        </tr>
      `).join('');
    } catch (err) {
      tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; color:#DC2626; padding:20px;">Failed to load complaints.</td></tr>';
    }
  }

  window.openResolveModal = function (ticketId) {
    document.getElementById('resolveTicketId').value = ticketId;
    document.getElementById('resolveNotes').value = '';
    const modal = document.getElementById('resolveComplaintModal');
    if (modal) modal.style.display = 'flex';
  };

  window.closeResolveModal = function () {
    const modal = document.getElementById('resolveComplaintModal');
    if (modal) modal.style.display = 'none';
  };

  window.submitResolveComplaint = async function () {
    const ticketId = document.getElementById('resolveTicketId').value;
    const status = document.getElementById('resolveAction').value;
    const notes = document.getElementById('resolveNotes').value.trim();

    if (!notes) {
      alert('Please enter formal resolution notes.');
      return;
    }

    try {
      const res = await adminFetch(`/complaints/${ticketId}/resolve`, {
        method: 'PUT',
        body: JSON.stringify({ status, resolution_notes: notes })
      });
      const data = await res.json();
      if (res.ok) {
        showToast('Dispute ticket updated!', 'success');
        closeResolveModal();
        loadAdminComplaints();
      } else {
        showToast(data.error || 'Failed to resolve ticket', 'error');
      }
    } catch (err) {
      showToast('Connection failed', 'error');
    }
  };

  // ============================================================================
  // 9. AUDIT LOGS
  // ============================================================================
  async function loadAdminAuditLogs() {
    const tbody = document.querySelector('#fullAuditLogsTable tbody');
    if (!tbody) return;
    tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:20px;">Loading complete audit trail...</td></tr>';

    try {
      const res = await adminFetch('/admin/audit-logs?limit=100');
      const data = await res.json();
      const logs = data.audit_logs || [];

      if (logs.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:20px;">No audit events recorded.</td></tr>';
        return;
      }

      tbody.innerHTML = logs.map(l => `
        <tr>
          <td>#${l.id}</td>
          <td>${new Date(l.created_at).toLocaleString('en-IN')}</td>
          <td>${l.user_id ? `#${l.user_id}` : 'System'} (${escapeHtml(l.user_role || 'anon')})</td>
          <td><span class="audit-code">${escapeHtml(l.action)}</span></td>
          <td>${escapeHtml(l.resource_type)} ${l.resource_id ? '#' + l.resource_id : ''}</td>
          <td><code>${escapeHtml(l.ip_address || '—')}</code></td>
          <td style="font-size:0.8rem; font-family:monospace; max-width:250px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${escapeHtml(l.metadata || '')}">
            ${escapeHtml(l.metadata || '—')}
          </td>
        </tr>
      `).join('');
    } catch (err) {
      tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; color:#DC2626; padding:20px;">Failed to load audit logs.</td></tr>';
    }
  }

  // ============================================================================
  // 10. PLATFORM SETTINGS
  // ============================================================================
  async function loadAdminSettings() {
    try {
      const res = await adminFetch('/admin/settings');
      if (res.ok) {
        const data = await res.json();
        const s = data.settings || {};
        if (s.platform_fee_percent != null) document.getElementById('settingCommission').value = s.platform_fee_percent;
        if (s.max_negotiation_discount_pct != null) document.getElementById('settingMaxDiscount').value = s.max_negotiation_discount_pct;
        if (s.maintenance_mode != null) document.getElementById('settingMaintenance').value = String(s.maintenance_mode);
      }
    } catch (err) {
      console.error('Settings load error:', err);
    }
  }

  const settingsForm = document.getElementById('adminSettingsForm');
  if (settingsForm) {
    settingsForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = document.getElementById('btnSaveSettings');
      setLoading(btn, true);

      const payload = {
        platform_fee_percent: parseFloat(document.getElementById('settingCommission').value),
        max_negotiation_discount_pct: parseFloat(document.getElementById('settingMaxDiscount').value),
        maintenance_mode: document.getElementById('settingMaintenance').value === 'true'
      };

      try {
        const res = await adminFetch('/admin/settings', {
          method: 'PUT',
          body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (res.ok) {
          showToast('Platform settings saved successfully!', 'success');
        } else {
          showToast(data.error || 'Failed to save settings', 'error');
        }
      } catch (err) {
        showToast('Connection failed', 'error');
      } finally {
        setLoading(btn, false);
      }
    });
  }

  // Initial Load
  loadAdminMetrics();

})();
