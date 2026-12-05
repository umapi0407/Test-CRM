import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { ShoppingBag, RefreshCw, Search, AlertTriangle, CheckCircle, Package, Plus, Edit, Trash2, X, Layers, Eye, FileSpreadsheet, Download, UploadCloud, CheckCircle2, AlertCircle } from 'lucide-react';
import type { ProductSet } from './ProductSetSelector';

export interface Product {
  _id: string;
  retailerId: string;
  name: string;
  description: string;
  price: number;
  currency: string;
  imageUrl: string;
  availability: string;
  status: string;
  lastSyncedAt: string;
}

export interface ParsedBulkProduct {
  retailerId: string;
  name: string;
  price: number;
  currency: string;
  description: string;
  imageUrl: string;
  availability: string;
  brand: string;
  url: string;
  isValid: boolean;
  errorMsg?: string;
}

interface CatalogPanelProps {
  token: string;
  API_BASE: string;
  showToastMsg: (msg: string, type: 'success' | 'error') => void;
}

export const CatalogPanel: React.FC<CatalogPanelProps> = ({ token, API_BASE, showToastMsg }) => {
  const [activeTab, setActiveTab] = useState<'products' | 'productSets'>('products');
  const [products, setProducts] = useState<Product[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [catalogId, setCatalogId] = useState('');
  const [connectionStatus, setConnectionStatus] = useState<'NOT_CONNECTED' | 'CONNECTED'>('NOT_CONNECTED');

  // Product Sets State
  const [productSets, setProductSets] = useState<ProductSet[]>([]);
  const [isLoadingSets, setIsLoadingSets] = useState(false);
  const [isSyncingSets, setIsSyncingSets] = useState(false);
  const [isCreateSetModalOpen, setIsCreateSetModalOpen] = useState(false);
  const [newSetName, setNewSetName] = useState('');
  const [selectedSkusForSet, setSelectedSkusForSet] = useState<string[]>([]);
  const [isSavingSet, setIsSavingSet] = useState(false);
  const [resolvedSetModal, setResolvedSetModal] = useState<{ set: ProductSet; products: Product[] } | null>(null);
  const [, setIsResolving] = useState(false);

  // CRUD Form States for Products
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [formSku, setFormSku] = useState('');
  const [formName, setFormName] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formPrice, setFormPrice] = useState(0);
  const [formCurrency, setFormCurrency] = useState('INR');
  const [formImageUrl, setFormImageUrl] = useState('');
  const [formAvailability, setFormAvailability] = useState('in stock');
  const [isSavingProduct, setIsSavingProduct] = useState(false);

  // Bulk Excel Import States
  const [isBulkModalOpen, setIsBulkModalOpen] = useState(false);
  const [bulkFileName, setBulkFileName] = useState('');
  const [bulkProducts, setBulkProducts] = useState<ParsedBulkProduct[]>([]);
  const [isParsingFile, setIsParsingFile] = useState(false);
  const [isUploadingBulk, setIsUploadingBulk] = useState(false);

  const fetchProducts = async (search = '') => {
    setIsLoading(true);
    try {
      const res = await fetch(`${API_BASE}/catalog/products?search=${encodeURIComponent(search)}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      
      if (res.ok) {
        if (data.status === 'CONNECTED') {
          setProducts(data.products || []);
          setCatalogId(data.catalogId || '');
          setConnectionStatus('CONNECTED');
        } else {
          setConnectionStatus('NOT_CONNECTED');
          setProducts([]);
        }
      } else {
        if (res.status === 403) {
          showToastMsg(data.message || 'WhatsApp Catalog access is disabled.', 'error');
        } else {
          showToastMsg(data.error || 'Failed to fetch catalog products.', 'error');
        }
      }
    } catch (err) {
      console.error('Error fetching catalog products:', err);
      showToastMsg('Failed to load products from server.', 'error');
    } finally {
      setIsLoading(false);
    }
  };

  const fetchProductSets = async () => {
    setIsLoadingSets(true);
    try {
      const url = catalogId
        ? `${API_BASE}/catalogs/${catalogId}/product-sets`
        : `${API_BASE}/catalog/product-sets`;
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok && data.productSets) {
        setProductSets(data.productSets);
      }
    } catch (err) {
      console.error('Error fetching product sets:', err);
    } finally {
      setIsLoadingSets(false);
    }
  };

  const handleSyncProducts = async () => {
    setIsSyncing(true);
    try {
      const res = await fetch(`${API_BASE}/catalog/sync`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        }
      });
      const data = await res.json();
      
      if (res.ok) {
        setProducts(data.products || []);
        showToastMsg(data.message || 'Catalog synced successfully!', 'success');
      } else {
        showToastMsg(data.error || 'Failed to sync with Meta.', 'error');
      }
    } catch (err) {
      console.error('Error syncing catalog products:', err);
      showToastMsg('Connection error during catalog sync.', 'error');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSyncProductSets = async () => {
    setIsSyncingSets(true);
    try {
      const url = catalogId
        ? `${API_BASE}/catalogs/${catalogId}/product-sets/sync`
        : `${API_BASE}/catalog/product-sets/sync`;
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        }
      });
      const data = await res.json();
      if (res.ok) {
        setProductSets(data.productSets || []);
        showToastMsg(data.message || 'Product Sets synced from Meta!', 'success');
      } else {
        showToastMsg(data.error || 'Failed to sync Product Sets.', 'error');
      }
    } catch (err) {
      console.error('Error syncing product sets:', err);
      showToastMsg('Connection error during Product Sets sync.', 'error');
    } finally {
      setIsSyncingSets(false);
    }
  };

  const handleCreateProductSet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSetName.trim()) {
      showToastMsg('Product Set name is required.', 'error');
      return;
    }
    if (selectedSkusForSet.length === 0) {
      showToastMsg('Select at least one product for this set.', 'error');
      return;
    }

    setIsSavingSet(true);
    try {
      const url = catalogId
        ? `${API_BASE}/catalogs/${catalogId}/product-sets`
        : `${API_BASE}/catalog/product-sets`;
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          name: newSetName.trim(),
          retailerIds: selectedSkusForSet
        })
      });
      const data = await res.json();
      if (res.ok) {
        showToastMsg(data.message || 'Product Set created successfully!', 'success');
        setIsCreateSetModalOpen(false);
        setNewSetName('');
        setSelectedSkusForSet([]);
        fetchProductSets();
      } else {
        showToastMsg(data.error || 'Failed to create Product Set.', 'error');
      }
    } catch (err) {
      console.error('Error creating product set:', err);
      showToastMsg('Error creating product set.', 'error');
    } finally {
      setIsSavingSet(false);
    }
  };

  const handleDeleteProductSet = async (setId: string) => {
    if (!window.confirm('Delete this Product Set from Meta and local records?')) return;
    try {
      const url = catalogId
        ? `${API_BASE}/catalogs/${catalogId}/product-sets/${setId}`
        : `${API_BASE}/catalog/product-sets/${setId}`;
      const res = await fetch(url, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok) {
        showToastMsg(data.message || 'Product Set deleted.', 'success');
        fetchProductSets();
      } else {
        showToastMsg(data.error || 'Failed to delete Product Set.', 'error');
      }
    } catch (err) {
      console.error('Error deleting product set:', err);
      showToastMsg('Connection error deleting Product Set.', 'error');
    }
  };

  const handleResolveProductSet = async (set: ProductSet) => {
    setIsResolving(true);
    try {
      const url = catalogId
        ? `${API_BASE}/catalogs/${catalogId}/product-sets/${set._id}/resolve`
        : `${API_BASE}/catalog/product-sets/${set._id}/resolve`;
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok) {
        setResolvedSetModal({ set, products: data.products || [] });
      } else {
        showToastMsg(data.error || 'Failed to resolve products for set.', 'error');
      }
    } catch (err) {
      console.error('Error resolving product set:', err);
      showToastMsg('Failed to resolve products.', 'error');
    } finally {
      setIsResolving(false);
    }
  };

  const handleOpenForm = (prod: Product | null = null) => {
    if (prod) {
      setEditingProduct(prod);
      setFormSku(prod.retailerId);
      setFormName(prod.name);
      setFormDescription(prod.description);
      setFormPrice(prod.price);
      setFormCurrency(prod.currency);
      setFormImageUrl(prod.imageUrl);
      setFormAvailability(prod.availability);
    } else {
      setEditingProduct(null);
      setFormSku('');
      setFormName('');
      setFormDescription('');
      setFormPrice(0);
      setFormCurrency('INR');
      setFormImageUrl('');
      setFormAvailability('in stock');
    }
    setIsFormOpen(true);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formSku.trim() || !formName.trim() || formPrice <= 0) {
      showToastMsg('SKU, Name, and positive Price are required.', 'error');
      return;
    }

    setIsSavingProduct(true);
    try {
      const url = editingProduct
        ? `${API_BASE}/catalog/products/${editingProduct._id}`
        : `${API_BASE}/catalog/products`;
      const method = editingProduct ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          retailerId: formSku.trim(),
          name: formName.trim(),
          description: formDescription.trim(),
          price: Number(formPrice),
          currency: formCurrency,
          imageUrl: formImageUrl.trim(),
          availability: formAvailability
        })
      });

      const data = await res.json();
      if (res.ok) {
        showToastMsg(data.message || 'Product saved successfully.', 'success');
        setIsFormOpen(false);
        fetchProducts(searchQuery);
      } else {
        showToastMsg(data.error || 'Failed to save product.', 'error');
      }
    } catch (err) {
      console.error('Error saving product:', err);
      showToastMsg('Connection error saving product.', 'error');
    } finally {
      setIsSavingProduct(false);
    }
  };

  const handleDelete = async (productId: string) => {
    if (!window.confirm('Are you sure you want to delete this product from Meta Catalog and local records?')) {
      return;
    }

    try {
      const res = await fetch(`${API_BASE}/catalog/products/${productId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();

      if (res.ok) {
        showToastMsg(data.message || 'Product deleted successfully.', 'success');
        fetchProducts(searchQuery);
      } else {
        showToastMsg(data.error || 'Failed to delete product.', 'error');
      }
    } catch (err) {
      console.error('Error deleting product:', err);
      showToastMsg('Connection error deleting product.', 'error');
    }
  };

  // --- BULK EXCEL IMPORT METHODS ---
  const handleDownloadSampleExcel = async () => {
    try {
      const xlsx = await import('xlsx');
      const sampleData = [
        {
          "SKU": "SHIRT-BLU-M",
          "Title": "Men's Slim Fit Casual Shirt (Blue, M)",
          "Price": 1299,
          "Currency": "INR",
          "Description": "100% premium breathable cotton fabric, slim fit casual button down shirt.",
          "Image URL": "https://images.unsplash.com/photo-1596755094514-f87e34085b2c",
          "Availability": "in stock",
          "Brand": "Urban Wear",
          "Product URL": "https://intency.in/shop/shirt-blu"
        },
        {
          "SKU": "EARBUDS-ANC-01",
          "Title": "Wireless ANC Earbuds Pro with Mic",
          "Price": 2499,
          "Currency": "INR",
          "Description": "Active Noise Cancellation, 40 hours total playtime with charging case, Bluetooth 5.3.",
          "Image URL": "https://images.unsplash.com/photo-1590658268037-6bf12165a8df",
          "Availability": "in stock",
          "Brand": "AudioSonic",
          "Product URL": "https://intency.in/shop/earbuds-pro"
        },
        {
          "SKU": "COFFEE-ROAST-250G",
          "Title": "Artisan Roasted Arabica Coffee Beans 250g",
          "Price": 449,
          "Currency": "INR",
          "Description": "Freshly medium-roasted whole beans with notes of hazelnut, chocolate and caramel.",
          "Image URL": "https://images.unsplash.com/photo-1587734195503-904fca47e0e9",
          "Availability": "in stock",
          "Brand": "Roasters Craft",
          "Product URL": "https://intency.in/shop/coffee-beans"
        },
        {
          "SKU": "WATCH-CHRONO-BLK",
          "Title": "Classic Minimalist Chronograph Leather Watch",
          "Price": 3999,
          "Currency": "INR",
          "Description": "Genuine Italian leather strap with scratch-resistant sapphire crystal glass.",
          "Image URL": "https://images.unsplash.com/photo-1523275335684-37898b6baf30",
          "Availability": "out of stock",
          "Brand": "Timepiece Co",
          "Product URL": "https://intency.in/shop/watch-chrono"
        }
      ];

      const worksheet = xlsx.utils.json_to_sheet(sampleData);
      worksheet['!cols'] = [
        { wch: 22 }, // SKU
        { wch: 42 }, // Title
        { wch: 12 }, // Price
        { wch: 10 }, // Currency
        { wch: 55 }, // Description
        { wch: 45 }, // Image URL
        { wch: 16 }, // Availability
        { wch: 20 }, // Brand
        { wch: 35 }  // Product URL
      ];

      const workbook = xlsx.utils.book_new();
      xlsx.utils.book_append_sheet(workbook, worksheet, 'Catalog_Products');
      xlsx.writeFile(workbook, 'whatsapp_catalog_products_sample.xlsx');
      showToastMsg('Sample Excel template downloaded successfully!', 'success');
    } catch (err: any) {
      console.error('Error generating sample excel:', err);
      showToastMsg('Failed to generate sample sheet: ' + err.message, 'error');
    }
  };

  const handleBulkFileChange = async (file: File) => {
    if (!file) return;
    setBulkFileName(file.name);
    setIsParsingFile(true);

    const reader = new FileReader();
    reader.onload = async (e: any) => {
      try {
        const xlsx = await import('xlsx');
        const data = new Uint8Array(e.target.result);
        const workbook = xlsx.read(data, { type: 'array' });
        const firstSheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[firstSheetName];
        const rows = xlsx.utils.sheet_to_json(worksheet, { header: 1 }) as any[][];

        if (rows.length < 2) {
          showToastMsg('Uploaded file is empty or missing data rows.', 'error');
          setIsParsingFile(false);
          return;
        }

        const rawHeaders = rows[0].map(h => String(h || '').trim());
        const normHeaders = rawHeaders.map(h => h.toLowerCase().replace(/[^a-z0-9]/g, ''));

        const findColIdx = (keywords: string[]) => {
          return rawHeaders.findIndex((_, idx) => {
            const h = normHeaders[idx];
            return keywords.some(k => h.includes(k));
          });
        };

        const skuIdx = findColIdx(['sku', 'retailerid', 'retailer', 'itemid', 'id', 'productid', 'code']);
        const nameIdx = findColIdx(['title', 'name', 'productname', 'itemname', 'product']);
        const priceIdx = findColIdx(['price', 'amount', 'cost', 'mrp', 'rate']);
        const currIdx = findColIdx(['currency', 'curr']);
        const descIdx = findColIdx(['description', 'desc', 'details', 'about']);
        const imgIdx = findColIdx(['imageurl', 'image', 'img', 'photo', 'picture']);
        const availIdx = findColIdx(['availability', 'stock', 'status']);
        const brandIdx = findColIdx(['brand', 'company', 'make']);
        const urlIdx = findColIdx(['producturl', 'url', 'link', 'weblink']);

        if (skuIdx === -1 || nameIdx === -1 || priceIdx === -1) {
          showToastMsg('Sheet must contain SKU / Retailer ID, Product Name / Title, and Price columns.', 'error');
          setIsParsingFile(false);
          return;
        }

        const parsed: ParsedBulkProduct[] = [];
        for (let i = 1; i < rows.length; i++) {
          const row = rows[i];
          if (!row || row.length === 0 || row.every(cell => cell === undefined || cell === '')) continue;

          const rawSku = skuIdx !== -1 ? String(row[skuIdx] || '').trim() : '';
          const rawName = nameIdx !== -1 ? String(row[nameIdx] || '').trim() : '';
          const rawPriceNum = priceIdx !== -1 ? parseFloat(String(row[priceIdx] || '').replace(/[^\d.]/g, '')) : NaN;
          const rawCurrency = currIdx !== -1 && row[currIdx] ? String(row[currIdx]).trim().toUpperCase() : 'INR';
          const rawDesc = descIdx !== -1 ? String(row[descIdx] || '').trim() : '';
          const rawImg = imgIdx !== -1 ? String(row[imgIdx] || '').trim() : '';
          const rawAvail = availIdx !== -1 ? String(row[availIdx] || '').trim().toLowerCase() : 'in stock';
          const rawBrand = brandIdx !== -1 ? String(row[brandIdx] || '').trim() : '';
          const rawUrl = urlIdx !== -1 ? String(row[urlIdx] || '').trim() : '';

          let isValid = true;
          let errorMsg = '';

          if (!rawSku) {
            isValid = false;
            errorMsg = 'Missing SKU';
          } else if (!rawName) {
            isValid = false;
            errorMsg = 'Missing Name';
          } else if (isNaN(rawPriceNum) || rawPriceNum <= 0) {
            isValid = false;
            errorMsg = 'Invalid Price';
          }

          parsed.push({
            retailerId: rawSku,
            name: rawName,
            price: isNaN(rawPriceNum) ? 0 : rawPriceNum,
            currency: rawCurrency || 'INR',
            description: rawDesc,
            imageUrl: rawImg || 'https://images.unsplash.com/photo-1542291026-7eec264c27ff',
            availability: rawAvail.includes('out') ? 'out of stock' : 'in stock',
            brand: rawBrand || 'CRM Store',
            url: rawUrl || 'https://intency.in',
            isValid,
            errorMsg
          });
        }

        setBulkProducts(parsed);
        setIsParsingFile(false);
        showToastMsg(`Parsed ${parsed.length} products from sheet!`, 'success');
      } catch (err: any) {
        console.error('Error parsing sheet:', err);
        showToastMsg('Failed to parse Excel file: ' + err.message, 'error');
        setIsParsingFile(false);
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const handleUploadBulkToMeta = async () => {
    const validItems = bulkProducts.filter(p => p.isValid);
    if (validItems.length === 0) {
      showToastMsg('No valid products found to upload. Please fix errors first.', 'error');
      return;
    }

    setIsUploadingBulk(true);
    try {
      const res = await fetch(`${API_BASE}/catalog/products/bulk`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ products: validItems })
      });

      const data = await res.json();
      if (res.ok && data.success) {
        showToastMsg(`Bulk Import Complete: ${data.imported} added, ${data.failed} failed.`, data.failed > 0 ? 'error' : 'success');
        setIsBulkModalOpen(false);
        setBulkProducts([]);
        setBulkFileName('');
        fetchProducts(searchQuery);
      } else {
        showToastMsg(data.error || 'Failed to upload bulk products to Meta.', 'error');
      }
    } catch (err: any) {
      console.error('Bulk upload error:', err);
      showToastMsg('Connection error during bulk upload: ' + err.message, 'error');
    } finally {
      setIsUploadingBulk(false);
    }
  };

  useEffect(() => {
    fetchProducts();
  }, [token]);

  useEffect(() => {
    if (connectionStatus === 'CONNECTED') {
      fetchProductSets();
    }
  }, [connectionStatus, catalogId]);

  useEffect(() => {
    const isAnyModalOpen = isFormOpen || isCreateSetModalOpen || !!resolvedSetModal || isBulkModalOpen;
    if (isAnyModalOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isFormOpen, isCreateSetModalOpen, resolvedSetModal, isBulkModalOpen]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    fetchProducts(searchQuery);
  };

  const toggleSkuSelection = (sku: string) => {
    if (selectedSkusForSet.includes(sku)) {
      setSelectedSkusForSet(selectedSkusForSet.filter(s => s !== sku));
    } else {
      setSelectedSkusForSet([...selectedSkusForSet, sku]);
    }
  };

  return (
    <div className="page-view animate-fade-in catalog-page">
      <div className="page-header catalog-header">
        <div>
          <h1>Meta WhatsApp Catalog</h1>
          <p>Browse, manage, and sync your product catalog & Product Sets from Meta Commerce Manager.</p>
        </div>

        {connectionStatus === 'CONNECTED' && (
          <div className="catalog-header-actions" style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
            {activeTab === 'products' ? (
              <>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    setIsBulkModalOpen(true);
                    setBulkProducts([]);
                    setBulkFileName('');
                  }}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '8px 16px', fontSize: '13px', fontWeight: 600, borderRadius: '8px', boxShadow: '0 1px 2px rgba(0,0,0,0.05)', background: '#ffffff', color: '#0f382c', border: '1px solid #cbd5e1' }}
                  title="Bulk Upload multiple products from Excel sheet"
                >
                  <FileSpreadsheet size={15} color="#059669" />
                  Bulk Import (Excel)
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => handleOpenForm()}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '8px 16px', fontSize: '13px', fontWeight: 600, borderRadius: '8px', boxShadow: '0 1px 2px rgba(0,0,0,0.05)' }}
                >
                  <Plus size={15} />
                  Add Product
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={isSyncing}
                  onClick={handleSyncProducts}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '8px 16px', fontSize: '13px', fontWeight: 600, borderRadius: '8px', boxShadow: '0 1px 2px rgba(0,0,0,0.05)' }}
                >
                  <RefreshCw size={15} className={isSyncing ? 'animate-spin' : ''} />
                  {isSyncing ? 'Syncing...' : 'Sync Products'}
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setIsCreateSetModalOpen(true)}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '8px 16px', fontSize: '13px', fontWeight: 600, borderRadius: '8px', boxShadow: '0 1px 2px rgba(0,0,0,0.05)' }}
                >
                  <Plus size={15} />
                  Create Product Set
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={isSyncingSets}
                  onClick={handleSyncProductSets}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '8px 16px', fontSize: '13px', fontWeight: 600, borderRadius: '8px', boxShadow: '0 1px 2px rgba(0,0,0,0.05)' }}
                >
                  <RefreshCw size={15} className={isSyncingSets ? 'animate-spin' : ''} />
                  {isSyncingSets ? 'Syncing Sets...' : 'Sync Product Sets'}
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {connectionStatus === 'NOT_CONNECTED' ? (
        <div className="glass-panel" style={{ padding: '40px', textAlign: 'center', marginTop: '24px' }}>
          <AlertTriangle size={48} style={{ color: 'var(--accent-secondary)', marginBottom: '16px' }} />
          <h3>Catalog Not Linked</h3>
          <p style={{ color: 'var(--text-muted)', maxWidth: '500px', margin: '8px auto 24px auto' }}>
            To use Catalog features, configure your Meta Catalog ID under the <strong>Meta Settings</strong> credentials panel.
          </p>
        </div>
      ) : (
        <>
          {/* Status & Search / Tabs Row */}
          <div className="catalog-top-row">
            <div className="glass-panel catalog-status-card" style={{ flex: '0 0 auto' }}>
              <div style={{ padding: '8px', background: 'rgba(34, 197, 94, 0.1)', borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <CheckCircle size={20} style={{ color: '#22c55e' }} />
              </div>
              <div style={{ minWidth: 0, overflow: 'hidden' }}>
                <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Linked Catalog ID</span>
                <div style={{ fontWeight: 'bold', fontSize: '14px', wordBreak: 'break-all' }}>{catalogId}</div>
              </div>
            </div>

            {/* Navigation Tabs */}
            <div className="glass-panel" style={{ display: 'inline-flex', alignItems: 'center', padding: '5px', gap: '6px', borderRadius: '12px' }}>
              <button
                type="button"
                className={`btn ${activeTab === 'products' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setActiveTab('products')}
                style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px', padding: '8px 18px', fontSize: '13px', fontWeight: 600, borderRadius: '8px', border: activeTab === 'products' ? 'none' : '1px solid #e2e8f0', boxShadow: activeTab === 'products' ? '0 2px 4px rgba(0,0,0,0.1)' : 'none' }}
              >
                <Package size={15} />
                Products ({products.length})
              </button>
              <button
                type="button"
                className={`btn ${activeTab === 'productSets' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setActiveTab('productSets')}
                style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px', padding: '8px 18px', fontSize: '13px', fontWeight: 600, borderRadius: '8px', border: activeTab === 'productSets' ? 'none' : '1px solid #e2e8f0', boxShadow: activeTab === 'productSets' ? '0 2px 4px rgba(0,0,0,0.1)' : 'none' }}
              >
                <Layers size={15} />
                Product Sets ({productSets.length})
              </button>
            </div>
          </div>

          {activeTab === 'products' ? (
            <>
              <div className="glass-panel catalog-search-card" style={{ marginBottom: '16px' }}>
                <form onSubmit={handleSearchSubmit} className="catalog-search-form">
                  <div style={{ flex: 1, position: 'relative', minWidth: 0 }}>
                    <Search size={18} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                    <input
                      type="text"
                      className="form-control"
                      placeholder="Search by name, SKU/Retailer ID or description..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      style={{ paddingLeft: '40px', width: '100%' }}
                    />
                  </div>
                  <button type="submit" className="btn btn-secondary catalog-search-btn">Search</button>
                </form>
              </div>

              {/* Products Grid */}
              <div className="glass-panel catalog-grid-panel">
                {isLoading ? (
                  <div className="catalog-grid">
                    {[1, 2, 3, 4, 5, 6].map(k => (
                      <div key={k} className="glass-panel" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px', borderRadius: '12px' }}>
                        <div className="skeleton-shimmer" style={{ width: '100%', height: '140px', borderRadius: '8px' }}></div>
                        <div className="skeleton-shimmer" style={{ width: '80%', height: '16px' }}></div>
                        <div className="skeleton-shimmer" style={{ width: '40%', height: '18px' }}></div>
                      </div>
                    ))}
                  </div>
                ) : products.length === 0 ? (
                  <div style={{ padding: '60px', textAlign: 'center', color: 'var(--text-muted)' }}>
                    <Package size={48} style={{ marginBottom: '16px', opacity: 0.5 }} />
                    <h3>No Products Found</h3>
                    <p>Click "Sync Products" to sync inventory from Meta Commerce Manager.</p>
                  </div>
                ) : (
                  <div className="catalog-grid">
                    {products.map((product) => (
                      <div key={product._id} className="product-card">
                        <div className="product-image-container">
                          {product.imageUrl ? (
                            <img src={product.imageUrl} alt={product.name} className="product-image" />
                          ) : (
                            <div className="product-image-placeholder">
                              <ShoppingBag size={36} />
                            </div>
                          )}
                          <span className={`product-badge ${product.availability === 'in stock' ? 'in-stock' : 'out-of-stock'}`}>
                            {product.availability}
                          </span>
                        </div>

                        <div className="product-details">
                          <h4 className="product-title" title={product.name}>{product.name}</h4>
                          <div className="product-sku">SKU: {product.retailerId}</div>
                          <div className="product-price">
                            {product.currency} {Number(product.price).toFixed(2)}
                          </div>
                          {product.description && (
                            <p className="product-desc" title={product.description}>{product.description}</p>
                          )}
                          <div className="product-footer-row">
                            <span className="sync-time">Synced {new Date(product.lastSyncedAt).toLocaleDateString()}</span>
                            <div style={{ display: 'flex', gap: '4px' }}>
                              <button
                                type="button"
                                className="btn-icon"
                                title="Edit Product"
                                onClick={() => handleOpenForm(product)}
                              >
                                <Edit size={14} />
                              </button>
                              <button
                                type="button"
                                className="btn-icon danger"
                                title="Delete Product"
                                onClick={() => handleDelete(product._id)}
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            /* Product Sets View */
            <div className="glass-panel" style={{ padding: '20px' }}>
              {isLoadingSets ? (
                <div style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)' }}>
                  Loading Product Sets...
                </div>
              ) : productSets.length === 0 ? (
                <div style={{ padding: '60px', textAlign: 'center', color: 'var(--text-muted)' }}>
                  <Layers size={48} style={{ marginBottom: '16px', opacity: 0.5 }} />
                  <h3>No Product Sets Found</h3>
                  <p>Click "Sync Product Sets" to fetch collections from Meta Commerce Manager or click "Create Product Set".</p>
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '16px' }}>
                  {productSets.map(set => (
                    <div key={set._id} style={{ background: '#ffffff', border: '1px solid #e2e8f0', boxShadow: '0 4px 12px rgba(0,0,0,0.03)', padding: '16px', borderRadius: '12px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                        <div>
                          <h4 style={{ margin: 0, fontSize: '16px', fontWeight: 'bold', color: '#0f172a' }}>{set.name}</h4>
                          <span style={{ fontSize: '11px', color: '#64748b' }}>ID: {set.metaProductSetId}</span>
                        </div>
                        <span className="product-badge in-stock" style={{ position: 'static', fontSize: '11px' }}>
                          {set.productCount || 0} products
                        </span>
                      </div>

                      <div style={{ fontSize: '12px', color: '#64748b', display: 'flex', gap: '12px' }}>
                        <span>Status: <strong style={{ color: set.status === 'active' ? '#16a34a' : '#dc2626' }}>{set.status}</strong></span>
                        {set.lastSyncedAt && (
                          <span>Synced: {new Date(set.lastSyncedAt).toLocaleDateString()}</span>
                        )}
                      </div>

                      <div style={{ display: 'flex', gap: '8px', marginTop: 'auto', paddingTop: '10px', borderTop: '1px solid #f1f5f9' }}>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ flex: 1, fontSize: '12px', padding: '6px 12px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px' }}
                          onClick={() => handleResolveProductSet(set)}
                        >
                          <Eye size={14} />
                          View Items
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ color: '#ef4444', padding: '6px 10px' }}
                          onClick={() => handleDeleteProductSet(set._id)}
                          title="Delete Product Set"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* Add / Edit Product Modal */}
      {isFormOpen && createPortal(
        <div
          className="account-modal-overlay"
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            width: '100vw',
            height: '100vh',
            backgroundColor: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(8px)',
            WebkitBackdropFilter: 'blur(8px)',
            zIndex: 99999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px'
          }}
          onClick={() => setIsFormOpen(false)}
        >
          <div
            className="account-modal-container"
            style={{
              width: '100%',
              maxWidth: '560px',
              backgroundColor: '#ffffff',
              border: '1px solid #cbd5e1',
              borderRadius: '16px',
              color: '#0f172a',
              overflow: 'hidden',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
              maxHeight: '88vh',
              display: 'flex',
              flexDirection: 'column',
              margin: 'auto'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="account-modal-header"
              style={{
                padding: '16px 20px',
                borderBottom: '1px solid #e2e8f0',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                backgroundColor: '#ffffff'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ width: '32px', height: '32px', borderRadius: '8px', backgroundColor: '#e0f2fe', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <ShoppingBag size={18} style={{ color: '#0284c7' }} />
                </div>
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: '#0f382c' }}>
                  {editingProduct ? 'Edit Product' : 'Add New Product'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', padding: '4px', borderRadius: '6px' }}
              >
                <X size={20} />
              </button>
            </div>

            <form
              onSubmit={handleSaveProduct}
              style={{
                padding: '20px',
                display: 'flex',
                flexDirection: 'column',
                gap: '14px',
                overflowY: 'auto',
                maxHeight: 'calc(88vh - 130px)'
              }}
            >
              <div className="form-group">
                <label style={{ display: 'block', fontSize: '12px', color: '#64748b', marginBottom: '6px', fontWeight: 600 }}>
                  SKU / Retailer ID *
                </label>
                <input
                  type="text"
                  className="form-control"
                  required
                  disabled={!!editingProduct}
                  value={formSku}
                  onChange={(e) => setFormSku(e.target.value)}
                  placeholder="e.g. SKU1001"
                />
              </div>

              <div className="form-group">
                <label style={{ display: 'block', fontSize: '12px', color: '#64748b', marginBottom: '6px', fontWeight: 600 }}>
                  Product Name *
                </label>
                <input
                  type="text"
                  className="form-control"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="e.g. Blue Denim Jacket"
                />
              </div>

              <div className="form-row" style={{ display: 'flex', gap: '12px' }}>
                <div className="form-group" style={{ flex: 1 }}>
                  <label style={{ display: 'block', fontSize: '12px', color: '#64748b', marginBottom: '6px', fontWeight: 600 }}>
                    Price *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    className="form-control"
                    required
                    value={formPrice}
                    onChange={(e) => setFormPrice(parseFloat(e.target.value) || 0)}
                  />
                </div>
                <div className="form-group" style={{ width: '100px' }}>
                  <label style={{ display: 'block', fontSize: '12px', color: '#64748b', marginBottom: '6px', fontWeight: 600 }}>
                    Currency
                  </label>
                  <input
                    type="text"
                    className="form-control"
                    value={formCurrency}
                    onChange={(e) => setFormCurrency(e.target.value.toUpperCase())}
                  />
                </div>
              </div>

              <div className="form-group">
                <label style={{ display: 'block', fontSize: '12px', color: '#64748b', marginBottom: '6px', fontWeight: 600 }}>
                  Image URL
                </label>
                <input
                  type="url"
                  className="form-control"
                  value={formImageUrl}
                  onChange={(e) => setFormImageUrl(e.target.value)}
                  placeholder="https://example.com/image.jpg"
                />
              </div>

              <div className="form-group">
                <label style={{ display: 'block', fontSize: '12px', color: '#64748b', marginBottom: '6px', fontWeight: 600 }}>
                  Availability
                </label>
                <select
                  className="form-control"
                  value={formAvailability}
                  onChange={(e) => setFormAvailability(e.target.value)}
                >
                  <option value="in stock">In Stock</option>
                  <option value="out of stock">Out of Stock</option>
                </select>
              </div>

              <div className="form-group">
                <label style={{ display: 'block', fontSize: '12px', color: '#64748b', marginBottom: '6px', fontWeight: 600 }}>
                  Description
                </label>
                <textarea
                  className="form-control"
                  rows={3}
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                />
              </div>

              <div
                style={{
                  paddingTop: '12px',
                  borderTop: '1px solid #e2e8f0',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'flex-end',
                  gap: '10px'
                }}
              >
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  style={{
                    padding: '8px 16px',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1',
                    backgroundColor: '#ffffff',
                    color: '#475569',
                    fontSize: '13px',
                    fontWeight: 600,
                    cursor: 'pointer'
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingProduct}
                  style={{
                    padding: '8px 20px',
                    borderRadius: '6px',
                    border: 'none',
                    backgroundColor: '#166534',
                    color: '#ffffff',
                    fontSize: '13px',
                    fontWeight: 600,
                    cursor: 'pointer'
                  }}
                >
                  {isSavingProduct ? 'Saving...' : 'Save Product'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Create Product Set Modal */}
      {isCreateSetModalOpen && createPortal(
        <div
          className="account-modal-overlay"
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            width: '100vw',
            height: '100vh',
            backgroundColor: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(8px)',
            WebkitBackdropFilter: 'blur(8px)',
            zIndex: 99999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px'
          }}
          onClick={() => setIsCreateSetModalOpen(false)}
        >
          <div
            className="account-modal-container"
            style={{
              width: '100%',
              maxWidth: '580px',
              backgroundColor: '#ffffff',
              border: '1px solid #cbd5e1',
              borderRadius: '16px',
              color: '#0f172a',
              overflow: 'hidden',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
              maxHeight: '88vh',
              display: 'flex',
              flexDirection: 'column',
              margin: 'auto'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="account-modal-header"
              style={{
                padding: '16px 20px',
                borderBottom: '1px solid #e2e8f0',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                backgroundColor: '#ffffff'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ width: '32px', height: '32px', borderRadius: '8px', backgroundColor: '#e0f2fe', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Layers size={18} style={{ color: '#0284c7' }} />
                </div>
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: '#0f382c' }}>
                  Create Product Set in Meta
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsCreateSetModalOpen(false)}
                style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', padding: '4px', borderRadius: '6px' }}
              >
                <X size={20} />
              </button>
            </div>

            <form
              onSubmit={handleCreateProductSet}
              style={{
                padding: '20px',
                display: 'flex',
                flexDirection: 'column',
                gap: '14px',
                overflowY: 'auto',
                maxHeight: 'calc(88vh - 130px)'
              }}
            >
              <div className="form-group">
                <label style={{ display: 'block', fontSize: '12px', color: '#64748b', marginBottom: '6px', fontWeight: 600 }}>
                  Product Set Name *
                </label>
                <input
                  type="text"
                  className="form-control"
                  required
                  value={newSetName}
                  onChange={(e) => setNewSetName(e.target.value)}
                  placeholder="e.g. Summer Collection"
                />
              </div>

              <div className="form-group">
                <label style={{ display: 'block', fontSize: '12px', color: '#64748b', marginBottom: '6px', fontWeight: 600 }}>
                  Select Products for this Set * ({selectedSkusForSet.length} selected)
                </label>
                <div style={{ maxHeight: '250px', overflowY: 'auto', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '8px', background: '#f8fafc' }}>
                  {products.length === 0 ? (
                    <div style={{ padding: '16px', fontStyle: 'italic', color: '#64748b' }}>
                      No products available in catalog. Please add or sync products first.
                    </div>
                  ) : (
                    products.map(p => (
                      <label key={p._id} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 10px', cursor: 'pointer', borderBottom: '1px solid #e2e8f0', background: '#ffffff', borderRadius: '4px', marginBottom: '4px' }}>
                        <input
                          type="checkbox"
                          checked={selectedSkusForSet.includes(p.retailerId)}
                          onChange={() => toggleSkuSelection(p.retailerId)}
                        />
                        <span style={{ fontWeight: '600', fontSize: '13px', color: '#0f172a' }}>{p.name}</span>
                        <span style={{ fontSize: '11px', color: '#64748b', marginLeft: 'auto' }}>SKU: {p.retailerId}</span>
                      </label>
                    ))
                  )}
                </div>
              </div>

              <div
                style={{
                  paddingTop: '12px',
                  borderTop: '1px solid #e2e8f0',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'flex-end',
                  gap: '10px'
                }}
              >
                <button
                  type="button"
                  onClick={() => setIsCreateSetModalOpen(false)}
                  style={{
                    padding: '8px 16px',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1',
                    backgroundColor: '#ffffff',
                    color: '#475569',
                    fontSize: '13px',
                    fontWeight: 600,
                    cursor: 'pointer'
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingSet}
                  style={{
                    padding: '8px 20px',
                    borderRadius: '6px',
                    border: 'none',
                    backgroundColor: '#166534',
                    color: '#ffffff',
                    fontSize: '13px',
                    fontWeight: 600,
                    cursor: 'pointer'
                  }}
                >
                  {isSavingSet ? 'Creating Set in Meta...' : 'Create Product Set'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Resolved Products View Modal */}
      {resolvedSetModal && createPortal(
        <div
          className="account-modal-overlay"
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            width: '100vw',
            height: '100vh',
            backgroundColor: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(8px)',
            WebkitBackdropFilter: 'blur(8px)',
            zIndex: 99999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px'
          }}
          onClick={() => setResolvedSetModal(null)}
        >
          <div
            className="account-modal-container"
            style={{
              width: '100%',
              maxWidth: '600px',
              backgroundColor: '#ffffff',
              border: '1px solid #cbd5e1',
              borderRadius: '16px',
              color: '#0f172a',
              overflow: 'hidden',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
              maxHeight: '88vh',
              display: 'flex',
              flexDirection: 'column',
              margin: 'auto'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="account-modal-header"
              style={{
                padding: '16px 20px',
                borderBottom: '1px solid #e2e8f0',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                backgroundColor: '#ffffff'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ width: '32px', height: '32px', borderRadius: '8px', backgroundColor: '#e0f2fe', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Eye size={18} style={{ color: '#0284c7' }} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: '#0f382c' }}>
                    Resolved Items: {resolvedSetModal.set.name}
                  </h3>
                  <span style={{ fontSize: '11px', color: '#64748b' }}>Meta ID: {resolvedSetModal.set.metaProductSetId}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setResolvedSetModal(null)}
                style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', padding: '4px', borderRadius: '6px' }}
              >
                <X size={20} />
              </button>
            </div>

            <div
              style={{
                padding: '20px',
                overflowY: 'auto',
                maxHeight: 'calc(88vh - 130px)'
              }}
            >
              {resolvedSetModal.products.length === 0 ? (
                <div style={{ padding: '24px', textAlign: 'center', color: '#64748b' }}>
                  No active products currently matched in this set.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {resolvedSetModal.products.map(prod => (
                    <div key={prod._id} style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '10px 14px', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px' }}>
                      {prod.imageUrl ? (
                        <img src={prod.imageUrl} alt={prod.name} style={{ width: '44px', height: '44px', objectFit: 'cover', borderRadius: '6px' }} />
                      ) : (
                        <div style={{ width: '44px', height: '44px', background: '#e2e8f0', borderRadius: '6px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#64748b' }}>
                          <ShoppingBag size={20} />
                        </div>
                      )}
                      <div>
                        <div style={{ fontWeight: 'bold', fontSize: '14px', color: '#0f172a' }}>{prod.name}</div>
                        <div style={{ fontSize: '12px', color: '#64748b' }}>SKU: {prod.retailerId} | {prod.currency} {prod.price}</div>
                      </div>
                      <span className={`product-badge ${prod.availability === 'in stock' ? 'in-stock' : 'out-of-stock'}`} style={{ marginLeft: 'auto', position: 'static', fontSize: '11px' }}>
                        {prod.availability}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div
              style={{
                padding: '14px 20px',
                borderTop: '1px solid #e2e8f0',
                backgroundColor: '#ffffff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'flex-end'
              }}
            >
              <button
                type="button"
                onClick={() => setResolvedSetModal(null)}
                style={{
                  padding: '8px 16px',
                  borderRadius: '6px',
                  border: '1px solid #cbd5e1',
                  backgroundColor: '#ffffff',
                  color: '#475569',
                  fontSize: '13px',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                Close
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* --- BULK PRODUCT IMPORT (EXCEL / CSV) MODAL --- */}
      {isBulkModalOpen && createPortal(
        <div
          className="modal-overlay"
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 999999,
            padding: '20px'
          }}
        >
          <div
            className="glass-panel animate-scale-up"
            style={{
              maxWidth: '920px',
              width: '95%',
              maxHeight: '92vh',
              backgroundColor: '#ffffff',
              borderRadius: '16px',
              border: '1px solid #e2e8f0',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden'
            }}
          >
            {/* Modal Header */}
            <div
              style={{
                padding: '18px 24px',
                borderBottom: '1px solid #e2e8f0',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                backgroundColor: '#ffffff'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ width: '38px', height: '38px', borderRadius: '10px', background: '#ecfdf5', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <FileSpreadsheet size={20} color="#059669" />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 700, color: '#0f382c' }}>
                    Bulk Product Import (Excel / CSV)
                  </h3>
                  <span style={{ fontSize: '12px', color: '#64748b' }}>
                    Add multiple products to WhatsApp Catalog at once using an Excel or CSV spreadsheet.
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!isUploadingBulk) {
                    setIsBulkModalOpen(false);
                    setBulkProducts([]);
                    setBulkFileName('');
                  }
                }}
                disabled={isUploadingBulk}
                style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', padding: '6px', borderRadius: '6px' }}
              >
                <X size={20} />
              </button>
            </div>

            {/* Modal Body */}
            <div
              style={{
                padding: '20px 24px',
                overflowY: 'auto',
                display: 'flex',
                flexDirection: 'column',
                gap: '18px',
                maxHeight: 'calc(92vh - 145px)'
              }}
            >
              {/* Instructions & Template Download Card */}
              <div
                style={{
                  padding: '16px 20px',
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: '12px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '14px'
                }}
              >
                <div style={{ flex: '1 1 360px' }}>
                  <div style={{ fontWeight: 700, fontSize: '13.5px', color: '#0f172a', marginBottom: '4px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span>Step 1: Download Sample Sheet Template</span>
                  </div>
                  <p style={{ margin: 0, fontSize: '12px', color: '#475569', lineHeight: 1.5 }}>
                    Download our ready-to-use template with columns like <strong>SKU</strong>, <strong>Title</strong>, <strong>Price</strong>, <strong>Currency</strong>, <strong>Description</strong>, and <strong>Image URL</strong>.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadSampleExcel}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '8px',
                    padding: '9px 18px',
                    borderRadius: '8px',
                    background: '#059669',
                    color: '#ffffff',
                    border: 'none',
                    fontWeight: 600,
                    fontSize: '13px',
                    cursor: 'pointer',
                    boxShadow: '0 2px 6px rgba(5, 150, 105, 0.25)',
                    transition: 'all 0.2s'
                  }}
                >
                  <Download size={16} />
                  Download Sample Excel Sheet (.xlsx)
                </button>
              </div>

              {/* Upload Dropzone */}
              <div
                style={{
                  border: '2px dashed #cbd5e1',
                  borderRadius: '12px',
                  padding: '24px 20px',
                  textAlign: 'center',
                  background: '#ffffff',
                  position: 'relative',
                  cursor: isParsingFile || isUploadingBulk ? 'not-allowed' : 'pointer',
                  transition: 'border-color 0.2s'
                }}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (e.dataTransfer.files && e.dataTransfer.files[0]) {
                    handleBulkFileChange(e.dataTransfer.files[0]);
                  }
                }}
              >
                <input
                  type="file"
                  accept=".xlsx, .xls, .csv"
                  onChange={(e) => {
                    if (e.target.files && e.target.files[0]) {
                      handleBulkFileChange(e.target.files[0]);
                    }
                  }}
                  disabled={isParsingFile || isUploadingBulk}
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '100%',
                    height: '100%',
                    opacity: 0,
                    cursor: isParsingFile || isUploadingBulk ? 'not-allowed' : 'pointer'
                  }}
                />
                <div style={{ width: '48px', height: '48px', margin: '0 auto 10px auto', borderRadius: '50%', background: '#eff6ff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <UploadCloud size={24} color="#2563eb" />
                </div>
                <div style={{ fontSize: '14px', fontWeight: 700, color: '#1e293b', marginBottom: '4px' }}>
                  {bulkFileName ? `Selected: ${bulkFileName}` : 'Choose or Drag & Drop your Product Excel File here'}
                </div>
                <div style={{ fontSize: '12px', color: '#64748b' }}>
                  Supports <strong>.XLSX</strong>, <strong>.XLS</strong>, or <strong>.CSV</strong> format (Up to 500 products per batch)
                </div>
              </div>

              {/* Validation Summary & Preview Table */}
              {bulkProducts.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <span style={{ fontSize: '13px', fontWeight: 700, color: '#0f172a' }}>
                        Parsed Products Preview
                      </span>
                      <span style={{ fontSize: '11px', fontWeight: 600, padding: '3px 8px', borderRadius: '6px', background: '#f1f5f9', color: '#475569' }}>
                        Total: {bulkProducts.length}
                      </span>
                      <span style={{ fontSize: '11px', fontWeight: 600, padding: '3px 8px', borderRadius: '6px', background: '#ecfdf5', color: '#059669' }}>
                        ✅ Ready: {bulkProducts.filter(p => p.isValid).length}
                      </span>
                      {bulkProducts.some(p => !p.isValid) && (
                        <span style={{ fontSize: '11px', fontWeight: 600, padding: '3px 8px', borderRadius: '6px', background: '#fef2f2', color: '#dc2626' }}>
                          ⚠️ Errors: {bulkProducts.filter(p => !p.isValid).length}
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setBulkProducts([]);
                        setBulkFileName('');
                      }}
                      style={{ background: 'none', border: 'none', color: '#ef4444', fontSize: '12px', cursor: 'pointer', fontWeight: 600 }}
                    >
                      Clear File
                    </button>
                  </div>

                  {/* Scrollable Products Table */}
                  <div style={{ border: '1px solid #e2e8f0', borderRadius: '10px', overflowX: 'auto', maxHeight: '340px' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px', textAlign: 'left' }}>
                      <thead>
                        <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569' }}>
                          <th style={{ padding: '10px 12px', width: '60px' }}>Status</th>
                          <th style={{ padding: '10px 12px', width: '120px' }}>SKU</th>
                          <th style={{ padding: '10px 12px' }}>Product Name</th>
                          <th style={{ padding: '10px 12px', width: '100px' }}>Price</th>
                          <th style={{ padding: '10px 12px', width: '90px' }}>Stock</th>
                          <th style={{ padding: '10px 12px', width: '60px' }}>Image</th>
                          <th style={{ padding: '10px 12px', width: '140px' }}>Note</th>
                        </tr>
                      </thead>
                      <tbody>
                        {bulkProducts.map((p, idx) => (
                          <tr key={idx} style={{ borderBottom: '1px solid #f1f5f9', background: p.isValid ? '#ffffff' : '#fff5f5' }}>
                            <td style={{ padding: '8px 12px' }}>
                              {p.isValid ? (
                                <CheckCircle2 size={16} color="#10b981" />
                              ) : (
                                <AlertCircle size={16} color="#ef4444" />
                              )}
                            </td>
                            <td style={{ padding: '8px 12px', fontWeight: 600, color: '#0f172a' }}>
                              {p.retailerId || '—'}
                            </td>
                            <td style={{ padding: '8px 12px', color: '#1e293b', maxWidth: '240px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={p.name}>
                              {p.name || '—'}
                            </td>
                            <td style={{ padding: '8px 12px', fontWeight: 600, color: '#059669' }}>
                              {p.currency} {p.price.toLocaleString()}
                            </td>
                            <td style={{ padding: '8px 12px' }}>
                              <span style={{ fontSize: '10.5px', padding: '2px 6px', borderRadius: '4px', background: p.availability === 'in stock' ? '#ecfdf5' : '#fef2f2', color: p.availability === 'in stock' ? '#059669' : '#dc2626', fontWeight: 600 }}>
                                {p.availability}
                              </span>
                            </td>
                            <td style={{ padding: '8px 12px' }}>
                              {p.imageUrl ? (
                                <img src={p.imageUrl} alt="preview" style={{ width: '28px', height: '28px', objectFit: 'cover', borderRadius: '4px' }} onError={(e) => { (e.target as any).style.display = 'none'; }} />
                              ) : (
                                <span style={{ color: '#94a3b8' }}>None</span>
                              )}
                            </td>
                            <td style={{ padding: '8px 12px', color: p.isValid ? '#059669' : '#dc2626', fontWeight: 500 }}>
                              {p.isValid ? 'Valid & Ready' : p.errorMsg}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div
              style={{
                padding: '16px 24px',
                borderTop: '1px solid #e2e8f0',
                backgroundColor: '#f8fafc',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '12px'
              }}
            >
              <div style={{ fontSize: '12px', color: '#64748b' }}>
                {bulkProducts.length > 0
                  ? `${bulkProducts.filter(p => p.isValid).length} of ${bulkProducts.length} products ready for sync.`
                  : 'Please upload an Excel or CSV file to start importing.'}
              </div>

              <div style={{ display: 'flex', gap: '10px' }}>
                <button
                  type="button"
                  onClick={() => {
                    setIsBulkModalOpen(false);
                    setBulkProducts([]);
                    setBulkFileName('');
                  }}
                  disabled={isUploadingBulk}
                  style={{
                    padding: '8px 16px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    backgroundColor: '#ffffff',
                    color: '#475569',
                    fontSize: '13px',
                    fontWeight: 600,
                    cursor: 'pointer'
                  }}
                >
                  Cancel
                </button>

                <button
                  type="button"
                  onClick={handleUploadBulkToMeta}
                  disabled={isUploadingBulk || bulkProducts.filter(p => p.isValid).length === 0}
                  style={{
                    padding: '9px 20px',
                    borderRadius: '8px',
                    border: 'none',
                    backgroundColor: bulkProducts.filter(p => p.isValid).length === 0 ? '#94a3b8' : '#0f382c',
                    color: '#ffffff',
                    fontSize: '13px',
                    fontWeight: 600,
                    cursor: bulkProducts.filter(p => p.isValid).length === 0 || isUploadingBulk ? 'not-allowed' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    boxShadow: '0 2px 8px rgba(15, 56, 44, 0.25)'
                  }}
                >
                  {isUploadingBulk ? (
                    <>
                      <RefreshCw size={15} className="animate-spin" />
                      Uploading Products to Meta...
                    </>
                  ) : (
                    <>
                      <UploadCloud size={15} />
                      Sync {bulkProducts.filter(p => p.isValid).length} Products to Meta
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};
