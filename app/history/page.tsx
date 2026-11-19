'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { TransactionRecord } from '@/types';
import ThemeToggle from '@/components/ThemeToggle';
import { formatWhatsAppNumber } from '@/lib/phoneUtils';

function formatCurrency(v: number) {
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0 }).format(v);
}

function formatDate(ts: number) {
  return new Date(ts).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export default function HistoryPage() {
  const [records, setRecords] = useState<TransactionRecord[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<TransactionRecord | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  
  // Search and Pagination States
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [totalRecords, setTotalRecords] = useState(0);
  const itemsPerPage = 10;

  // Debounce search query input (400ms delay)
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(searchQuery);
      setCurrentPage(1); // Reset to page 1 on new search term
    }, 400);
    return () => clearTimeout(handler);
  }, [searchQuery]);

  // Load records from DB based on pagination and debounced search term
  useEffect(() => {
    setLoaded(false);
    
    // Fetch directly from Neon database with server-side pagination & search
    fetch(`/api/sign-data?search=${encodeURIComponent(debouncedSearch)}&page=${currentPage}&limit=${itemsPerPage}`)
      .then((res) => {
        if (!res.ok) throw new Error('Failed to fetch from DB');
        return res.json();
      })
      .then(({ list, total }) => {
        if (list) {
          const mapped: TransactionRecord[] = list.map((item: any) => ({
            id: item.id,
            invoiceNumber: item.data.invoiceNumber || `INV-${item.id.toUpperCase()}`,
            createdAt: new Date(item.createdAt).getTime(),
            expiresAt: new Date(item.expiresAt).getTime(),
            formData: item.data
          }));
          setRecords(mapped);
          setTotalRecords(total !== undefined ? total : list.length);
        }
      })
      .catch((err) => {
        console.error('Error fetching history from Postgres DB:', err);
        setRecords([]);
        setTotalRecords(0);
      })
      .finally(() => {
        setLoaded(true);
      });
  }, [debouncedSearch, currentPage]);

  const handleDeleteRequest = (id: string) => {
    const target = records.find((r) => r.id === id);
    if (target) {
      setDeleteTarget(target);
    }
  };

  const confirmDelete = () => {
    if (deleteTarget) {
      fetch(`/api/sign-data?id=${deleteTarget.id}`, {
        method: 'DELETE',
      })
      .then((res) => {
        if (!res.ok) throw new Error('Gagal menghapus dari database');
        setRecords((prev) => prev.filter((r) => r.id !== deleteTarget.id));
        setTotalRecords((prev) => Math.max(0, prev - 1));
        setDeleteTarget(null);
      })
      .catch((err: any) => {
        alert(err.message || 'Gagal menghapus invoice.');
      });
    }
  };

  const handleExportExcel = async () => {
    try {
      setIsExporting(true);

      // Fetch all invoice records from DB
      const res = await fetch('/api/sign-data?all=true');
      if (!res.ok) {
        throw new Error('Gagal mengambil data dari server');
      }

      const { list } = await res.json();
      if (!list || list.length === 0) {
        alert('Tidak ada data invoice untuk diunduh.');
        return;
      }

      // Dynamically import xlsx for client-side download without bundling overhead
      const XLSX = await import('xlsx');

      // Filter fields: ID Invoice, Nama Customer, No Telepon
      const rows = [
        ['ID Invoice', 'Nama Customer', 'No Telepon'],
        ...list.map((item: any) => {
          const idInvoice = item.data?.invoiceNumber || (item.id ? `INV-${item.id.toUpperCase()}` : '—');
          const customerName = item.data?.renterName || item.renterName || '—';
          const phone = item.data?.phone || item.phone || '—';
          return [idInvoice, customerName, phone];
        })
      ];

      // Convert array of arrays to worksheet
      const ws = XLSX.utils.aoa_to_sheet(rows);

      // Ensure phone numbers (Column C, index 2) are explicitly formatted as text to preserve leading zeros
      const range = XLSX.utils.decode_range(ws['!ref'] || 'A1');
      for (let R = 1; R <= range.e.r; ++R) {
        const cellRef = XLSX.utils.encode_cell({ r: R, c: 2 });
        if (ws[cellRef]) {
          ws[cellRef].t = 's';
          ws[cellRef].z = '@';
        }
      }

      // Set clean column widths
      ws['!cols'] = [
        { wch: 25 }, // ID Invoice
        { wch: 32 }, // Nama Customer
        { wch: 22 }, // No Telepon
      ];

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Daftar Invoice');

      // Filename format: Daftar_Invoice_YYYY-MM-DD.xlsx
      const dateStr = new Date().toISOString().split('T')[0];
      XLSX.writeFile(wb, `Daftar_Invoice_${dateStr}.xlsx`);
    } catch (err: any) {
      console.error('Error exporting to Excel:', err);
      alert('Terjadi kesalahan saat mengunduh data Excel: ' + (err.message || ''));
    } finally {
      setIsExporting(false);
    }
  };

  const totalPages = Math.ceil(totalRecords / itemsPerPage);
  const paginatedRecords = records;

  return (
    <>
      {/* Top Header Bar matching mockup */}
      <div className="main-header-bar no-print">
        <div className="search-container">
          <svg className="search-icon-svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="11" cy="11" r="8"></circle>
            <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
          </svg>
          <input
            type="text"
            className="search-input-field"
            placeholder="Cari invoice..."
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setCurrentPage(1); // Reset to page 1 on search
            }}
          />
        </div>
        <div className="main-header-actions">
          <ThemeToggle />
        </div>
      </div>

      <div className="page-inner">
        <div className="page-header">
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem' }}>
            <div>
              <h1 className="page-title">Riwayat Penyewaan</h1>
              <p className="page-subtitle">
                Menampilkan daftar invoice dan perjanjian sewa yang tersimpan di database.
              </p>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={handleExportExcel}
                disabled={isExporting}
                className="btn btn-outline no-print"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  borderColor: '#16a34a',
                  color: '#16a34a',
                  background: 'var(--bg-card)',
                  cursor: isExporting ? 'not-allowed' : 'pointer',
                  opacity: isExporting ? 0.7 : 1,
                  fontWeight: 600,
                  fontSize: '0.875rem',
                  padding: '0.5rem 1rem',
                  borderRadius: 'var(--radius)'
                }}
                title="Download semua list invoice dalam format Excel (.xlsx)"
              >
                {isExporting ? (
                  <svg className="animate-spin" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" style={{ animation: 'spin 1s linear infinite' }}>
                    <circle cx="12" cy="12" r="10" strokeOpacity="0.25" />
                    <path d="M12 2a10 10 0 0 1 10 10" />
                  </svg>
                ) : (
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                    <polyline points="14 2 14 8 20 8"></polyline>
                    <path d="M8 13h8"></path>
                    <path d="M8 17h8"></path>
                    <path d="M10 9h4"></path>
                  </svg>
                )}
                <span>{isExporting ? 'Mengunduh...' : 'Download Excel'}</span>
              </button>
              <Link href="/" className="btn btn-primary no-print" id="new-transaction-btn">
                + Transaksi Baru
              </Link>
            </div>
          </div>

          {loaded && records.length > 0 && (
            <div style={{ marginTop: '0.875rem', padding: '0.625rem 0.875rem', background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: 8, fontSize: '0.8125rem', color: '#1e40af', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
                <circle cx="12" cy="12" r="10"></circle>
                <line x1="12" y1="16" x2="12" y2="12"></line>
                <line x1="12" y1="8" x2="12.01" y2="8"></line>
              </svg>
              <span>Data riwayat ini disimpan di database. Hapus secara manual jika transaksi sudah tidak diperlukan.</span>
            </div>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem', borderBottom: '1px solid var(--border)', paddingBottom: '0.5rem', marginTop: '1.5rem' }}>
          <h2 style={{ fontSize: '1.125rem', fontWeight: 800, color: 'var(--text-primary)' }}>Invoice Rental</h2>
        </div>

        {!loaded ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginTop: '1.5rem' }}>
            {/* Pulsing Table Header */}
            <div style={{ height: '40px', background: 'var(--border)', borderRadius: '8px', opacity: 0.5, animation: 'pulse-glow 1.5s infinite' }} />
            
            {/* Pulsing Rows */}
            {Array.from({ length: 5 }).map((_, idx) => (
              <div 
                key={idx} 
                className="no-print"
                style={{ 
                  display: 'grid', 
                  gridTemplateColumns: '1.5fr 1.2fr 2fr 2fr 1fr 1.5fr 1.5fr', 
                  gap: '1rem', 
                  padding: '1.25rem 1rem', 
                  border: '1px solid var(--border)', 
                  borderRadius: 'var(--radius)',
                  alignItems: 'center',
                  background: 'var(--bg-card)'
                }}
              >
                <div style={{ height: '14px', background: 'var(--border)', borderRadius: '4px', animation: 'pulse-glow 1.5s infinite' }} />
                <div style={{ height: '14px', background: 'var(--border)', borderRadius: '4px', animation: 'pulse-glow 1.5s infinite' }} />
                <div style={{ height: '14px', background: 'var(--border)', borderRadius: '4px', animation: 'pulse-glow 1.5s infinite' }} />
                <div style={{ height: '14px', background: 'var(--border)', borderRadius: '4px', animation: 'pulse-glow 1.5s infinite' }} />
                <div style={{ height: '14px', background: 'var(--border)', borderRadius: '4px', animation: 'pulse-glow 1.5s infinite' }} />
                <div style={{ height: '22px', background: 'var(--border)', borderRadius: '50px', animation: 'pulse-glow 1.5s infinite' }} />
                <div style={{ height: '30px', background: 'var(--border)', borderRadius: '6px', animation: 'pulse-glow 1.5s infinite' }} />
              </div>
            ))}
            <style jsx>{`
              @keyframes pulse-glow {
                0%, 100% { opacity: 0.6; }
                50% { opacity: 0.3; }
              }
            `}</style>
          </div>
        ) : records.length === 0 ? (
          <div className="empty-state">
            <div className="empty-state-icon">
              <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" style={{ color: 'var(--text-muted)' }}>
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                <polyline points="14 2 14 8 20 8"></polyline>
                <line x1="16" y1="13" x2="8" y2="13"></line>
                <line x1="16" y1="17" x2="8" y2="17"></line>
                <polyline points="10 9 9 9 8 9"></polyline>
              </svg>
            </div>
            <p className="empty-state-title">Belum ada riwayat transaksi</p>
            <p className="empty-state-desc">
              Invoice yang Anda buat akan muncul di sini. Buat transaksi baru untuk memulai.
            </p>
            <Link href="/" className="btn btn-primary" id="start-transaction-btn">
              Buat Transaksi Baru
            </Link>
          </div>
        ) : totalRecords === 0 ? (
          <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-secondary)' }}>
            <p style={{ fontSize: '1rem', fontWeight: 600 }}>Tidak ada hasil pencarian ditemukan</p>
            <p style={{ fontSize: '0.8125rem', marginTop: '0.25rem' }}>Coba cari nama penyewa, no plat, atau nomor invoice lainnya.</p>
          </div>
        ) : (
          <>
            <p style={{ marginBottom: '1.25rem', fontSize: '0.875rem', color: 'var(--text-secondary)' }}>
              Menampilkan {paginatedRecords.length} dari {totalRecords} invoice ditemukan
            </p>

            <div className="table-responsive-custom" style={{ overflowX: 'auto', background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', boxShadow: 'var(--shadow-sm)' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem', textAlign: 'left' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border)', background: 'var(--bg-hover)' }}>
                    <th style={{ padding: '1rem', fontWeight: 700, color: 'var(--text-secondary)', fontSize: '0.75rem', textTransform: 'uppercase' }}>No. Invoice</th>
                    <th style={{ padding: '1rem', fontWeight: 700, color: 'var(--text-secondary)', fontSize: '0.75rem', textTransform: 'uppercase' }}>Tanggal</th>
                    <th style={{ padding: '1rem', fontWeight: 700, color: 'var(--text-secondary)', fontSize: '0.75rem', textTransform: 'uppercase' }}>Penyewa</th>
                    <th style={{ padding: '1rem', fontWeight: 700, color: 'var(--text-secondary)', fontSize: '0.75rem', textTransform: 'uppercase' }}>Kendaraan / Plat</th>
                    <th style={{ padding: '1rem', fontWeight: 700, color: 'var(--text-secondary)', fontSize: '0.75rem', textTransform: 'uppercase' }}>Total</th>
                    <th style={{ padding: '1rem', fontWeight: 700, color: 'var(--text-secondary)', fontSize: '0.75rem', textTransform: 'uppercase' }}>Status TTD</th>
                    <th style={{ padding: '1rem', fontWeight: 700, color: 'var(--text-secondary)', fontSize: '0.75rem', textTransform: 'uppercase', textAlign: 'right' }}>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedRecords.map((record) => {
                    const f = record.formData;
                    const hasRentalSig = !!f.signatureRental;
                    const hasRenterSig = !!f.signatureRenter;
                    
                    let statusText = '';
                    let statusBg = '';
                    let statusColor = '';
                    let dotColor = '';

                    if (hasRentalSig && hasRenterSig) {
                      statusText = 'Sudah Ditandatangani';
                      statusBg = 'var(--success-muted)';
                      statusColor = 'var(--success)';
                      dotColor = 'var(--success)';
                    } else if (!hasRentalSig && !hasRenterSig) {
                      statusText = 'Belum Ditandatangani';
                      statusBg = 'var(--danger-muted)';
                      statusColor = 'var(--danger)';
                      dotColor = 'var(--danger)';
                    } else {
                      statusText = 'Tanda Tangan Parsial';
                      statusBg = 'var(--warning-muted)';
                      statusColor = 'var(--warning)';
                      dotColor = 'var(--warning)';
                    }

                    return (
                      <tr key={record.id} style={{ borderBottom: '1px solid var(--border)', transition: 'background 0.2s ease' }} className="table-row-hover">
                        <td style={{ padding: '1rem', fontWeight: 700, color: 'var(--text-primary)' }}>{record.invoiceNumber}</td>
                        <td style={{ padding: '1rem', color: 'var(--text-secondary)', fontSize: '0.8125rem' }}>{formatDate(record.createdAt)}</td>
                        <td style={{ padding: '1rem', color: 'var(--text-primary)' }}>
                          <div style={{ fontWeight: 600 }}>{f.renterName || '—'}</div>
                          {f.phone && (
                            <a
                              href={`https://wa.me/${formatWhatsAppNumber(f.phone)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.25rem',
                                fontSize: '0.75rem',
                                color: '#25D366',
                                textDecoration: 'none',
                                marginTop: '0.15rem'
                              }}
                              title="Buka WhatsApp Penyewa"
                            >
                              <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                                <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946.003-6.556 5.338-11.891 11.893-11.891 3.181.001 6.167 1.24 8.413 3.488 2.245 2.248 3.481 5.236 3.48 8.414-.003 6.557-5.338 11.892-11.893 11.892-1.99-.001-3.951-.5-5.688-1.448l-6.305 1.654zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-.999 3.648 3.742-.981z"/>
                              </svg>
                              <span>{f.phone}</span>
                            </a>
                          )}
                        </td>
                        <td style={{ padding: '1rem', color: 'var(--text-primary)' }}>
                          <div style={{ fontWeight: 600 }}>{f.vehicleName || '—'}</div>
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600 }}>{f.policeNumber || '—'}</span>
                        </td>
                        <td style={{ padding: '1rem', fontWeight: 700, color: 'var(--text-primary)' }}>{formatCurrency(f.totalCharge || 0)}</td>
                        <td style={{ padding: '1rem' }}>
                          <span style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.375rem',
                            background: statusBg,
                            color: statusColor,
                            padding: '0.25rem 0.625rem',
                            borderRadius: '50px',
                            fontSize: '0.75rem',
                            fontWeight: 700
                          }}>
                            <span style={{ width: '6px', height: '6px', background: dotColor, borderRadius: '50%' }}></span>
                            {statusText}
                          </span>
                        </td>
                        <td style={{ padding: '1rem', textAlign: 'right' }}>
                          <div style={{ display: 'inline-flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
                            <Link href={`/invoice/${record.id}`} className="btn btn-sm btn-outline" style={{ height: '30px', padding: '0 0.75rem', fontSize: '0.75rem', lineHeight: '28px' }}>
                              Lihat
                            </Link>
                            <Link href={record.formData?.dashboardVersion === 'dashboard1' ? `/?edit=${record.id}` : `/dashboard2?edit=${record.id}`} className="btn btn-sm btn-outline" style={{ borderColor: 'var(--accent)', color: 'var(--accent)', height: '30px', padding: '0 0.75rem', fontSize: '0.75rem', lineHeight: '28px' }}>
                              Edit
                            </Link>
                            <button
                              type="button"
                              className="btn btn-sm btn-danger"
                              onClick={() => handleDeleteRequest(record.id)}
                              style={{ height: '30px', padding: '0 0.75rem', fontSize: '0.75rem' }}
                            >
                              Hapus
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination Controls */}
            {totalPages > 1 && (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', marginTop: '1.5rem', padding: '0.5rem 0' }}>
                <button
                  type="button"
                  className="btn btn-outline"
                  disabled={currentPage === 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  style={{ padding: '0.4rem 0.8rem', fontSize: '0.8125rem', height: 'auto', minWidth: 'auto' }}
                >
                  Sebelumnya
                </button>
                
                {Array.from({ length: totalPages }).map((_, idx) => {
                  const pageNum = idx + 1;
                  const isCurrent = pageNum === currentPage;
                  return (
                    <button
                      key={pageNum}
                      type="button"
                      className={`btn ${isCurrent ? 'btn-primary' : 'btn-outline'}`}
                      onClick={() => setCurrentPage(pageNum)}
                      style={{
                        padding: '0.4rem 0.8rem',
                        fontSize: '0.8125rem',
                        height: 'auto',
                        minWidth: '36px',
                        background: isCurrent ? 'var(--accent)' : 'transparent',
                        borderColor: isCurrent ? 'var(--accent)' : 'var(--border)',
                        color: isCurrent ? '#fff' : 'var(--text-primary)'
                      }}
                    >
                      {pageNum}
                    </button>
                  );
                })}

                <button
                  type="button"
                  className="btn btn-outline"
                  disabled={currentPage === totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  style={{ padding: '0.4rem 0.8rem', fontSize: '0.8125rem', height: 'auto', minWidth: 'auto' }}
                >
                  Selanjutnya
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Custom Confirmation Delete Modal */}
      {deleteTarget && (
        <div className="custom-modal-backdrop no-print" style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(15, 23, 42, 0.6)',
          backdropFilter: 'blur(8px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 999
        }}>
          <div className="custom-modal-box" style={{
            background: 'var(--bg-card)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--radius)',
            boxShadow: 'var(--shadow-lg)',
            width: '90%',
            maxWidth: '400px',
            padding: '1.75rem',
            textAlign: 'center'
          }}>
            <div style={{
              width: '56px',
              height: '56px',
              borderRadius: '50%',
              background: 'var(--danger-muted)',
              color: 'var(--danger)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 1.25rem'
            }}>
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="3 6 5 6 21 6"></polyline>
                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                <line x1="10" y1="11" x2="10" y2="17"></line>
                <line x1="14" y1="11" x2="14" y2="17"></line>
              </svg>
            </div>
            <h3 style={{ fontSize: '1.125rem', fontWeight: 800, color: 'var(--text-primary)', marginBottom: '0.5rem' }}>Hapus Invoice?</h3>
            <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', marginBottom: '1.75rem', lineHeight: 1.5 }}>
              Apakah Anda yakin ingin menghapus invoice <strong>{deleteTarget.invoiceNumber}</strong>? Tindakan ini tidak dapat dibatalkan.
            </p>
            <div style={{ display: 'flex', gap: '0.75rem' }}>
              <button
                type="button"
                className="btn btn-outline"
                style={{ flex: 1 }}
                onClick={() => setDeleteTarget(null)}
              >
                Batal
              </button>
              <button
                type="button"
                className="btn btn-danger"
                style={{ flex: 1 }}
                onClick={confirmDelete}
              >
                Ya, Hapus
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
