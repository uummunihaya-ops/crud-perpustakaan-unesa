const express = require('express');
const router = express.Router();
const db = require('../db');

function tanggalHariIni() {
    return new Date().toLocaleDateString('en-CA');
}

// Daftar & filter peminjaman
router.get('/', async (req, res, next) => {
    try {
        const status = req.query.status || '';
        let sql = `SELECT p.id_pinjam, a.nama, b.judul, p.tgl_pinjam, p.tgl_kembali, p.status,
                   CASE WHEN p.status = 'dipinjam'
                        THEN GREATEST(DATEDIFF(CURDATE(), p.tgl_pinjam) - 7, 0)
                        ELSE 0 END AS hari_terlambat
                   FROM peminjaman p
                   INNER JOIN anggota a ON a.id_anggota = p.id_anggota
                   INNER JOIN buku b ON b.id_buku = p.id_buku`;

        const params = [];
        if (status === 'dipinjam' || status === 'kembali') {
            sql += ' WHERE p.status = ?';
            params.push(status);
        }
        sql += ' ORDER BY p.tgl_pinjam DESC, p.id_pinjam DESC';

        const [daftar] = await db.query(sql, params);
        res.render('peminjaman/index', { title: 'Data Peminjaman', daftar, status });
    } catch (err) {
        next(err);
    }
});

// Form tambah peminjaman
router.get('/tambah', async (req, res, next) => {
    try {
        const data = { id_anggota: '', id_buku: '', tgl_pinjam: tanggalHariIni() };
        const [anggota] = await db.query('SELECT id_anggota, nama FROM anggota ORDER BY id_anggota');
        const [buku] = await db.query('SELECT id_buku, judul, stok FROM buku WHERE stok > 0 ORDER BY judul');
        res.render('peminjaman/tambah', { title: 'Pinjam Buku', data, errors: [], anggota, buku });
    } catch (err) {
        next(err);
    }
});

// Proses tambah peminjaman (transaksi)
router.post('/tambah', async (req, res, next) => {
    const data = {
        id_anggota: (req.body.id_anggota || '').trim(),
        id_buku: (req.body.id_buku || '').trim(),
        tgl_pinjam: (req.body.tgl_pinjam || '').trim()
    };
    const errors = [];

    if (!data.id_anggota || !data.id_buku) {
        errors.push('Anggota dan buku wajib dipilih.');
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data.tgl_pinjam)) {
        errors.push('Tanggal pinjam tidak valid.');
    }

    if (errors.length === 0) {
        const conn = await db.getConnection();
        try {
            await conn.beginTransaction();

            const [rows] = await conn.query('SELECT stok FROM buku WHERE id_buku = ? FOR UPDATE', [data.id_buku]);
            if (rows.length === 0 || rows[0].stok < 1) {
                const err = new Error('Stok buku habis atau buku tidak ditemukan.');
                err.isUserError = true;
                throw err;
            }

            await conn.query(
                `INSERT INTO peminjaman (id_anggota, id_buku, tgl_pinjam, status)
                 VALUES (?, ?, ?, 'dipinjam')`,
                [data.id_anggota, data.id_buku, data.tgl_pinjam]
            );
            await conn.query('UPDATE buku SET stok = stok - 1 WHERE id_buku = ?', [data.id_buku]);

            await conn.commit();
            req.flash('success', 'Peminjaman berhasil dicatat.');
            return res.redirect('/peminjaman');
        } catch (err) {
            await conn.rollback();
            if (err.isUserError) {
                errors.push(err.message);
            } else {
                return next(err);
            }
        } finally {
            conn.release();
        }
    }

    try {
        const [anggota] = await db.query('SELECT id_anggota, nama FROM anggota ORDER BY id_anggota');
        const [buku] = await db.query('SELECT id_buku, judul, stok FROM buku WHERE stok > 0 ORDER BY judul');
        res.render('peminjaman/tambah', { title: 'Pinjam Buku', data, errors, anggota, buku });
    } catch (err) {
        next(err);
    }
});

// Proses pengembalian buku (transaksi)
router.post('/:id_pinjam/kembalikan', async (req, res, next) => {
    const { id_pinjam } = req.params;
    const conn = await db.getConnection();
    try {
        await conn.beginTransaction();

        const [rows] = await conn.query(
            'SELECT id_buku, status FROM peminjaman WHERE id_pinjam = ? FOR UPDATE',
            [id_pinjam]
        );
        if (rows.length === 0 || rows[0].status !== 'dipinjam') {
            const err = new Error('Transaksi tidak ditemukan atau sudah dikembalikan.');
            err.isUserError = true;
            throw err;
        }

        await conn.query(
            "UPDATE peminjaman SET status = 'kembali', tgl_kembali = CURDATE() WHERE id_pinjam = ?",
            [id_pinjam]
        );
        await conn.query('UPDATE buku SET stok = stok + 1 WHERE id_buku = ?', [rows[0].id_buku]);

        await conn.commit();
        req.flash('success', 'Buku berhasil dikembalikan.');
    } catch (err) {
        await conn.rollback();
        if (err.isUserError) {
            req.flash('danger', err.message);
        } else {
            return next(err);
        }
    } finally {
        conn.release();
    }

    res.redirect('/peminjaman');
});

// Hapus transaksi peminjaman (transaksi)
router.post('/:id_pinjam/hapus', async (req, res, next) => {
    const { id_pinjam } = req.params;
    const conn = await db.getConnection();
    try {
        await conn.beginTransaction();

        const [rows] = await conn.query(
            'SELECT id_buku, status FROM peminjaman WHERE id_pinjam = ? FOR UPDATE',
            [id_pinjam]
        );
        if (rows.length === 0) {
            const err = new Error('Transaksi tidak ditemukan.');
            err.isUserError = true;
            throw err;
        }

        if (rows[0].status === 'dipinjam') {
            await conn.query('UPDATE buku SET stok = stok + 1 WHERE id_buku = ?', [rows[0].id_buku]);
        }
        await conn.query('DELETE FROM peminjaman WHERE id_pinjam = ?', [id_pinjam]);

        await conn.commit();
        req.flash('success', 'Transaksi berhasil dihapus.');
    } catch (err) {
        await conn.rollback();
        if (err.isUserError) {
            req.flash('danger', err.message);
        } else {
            return next(err);
        }
    } finally {
        conn.release();
    }

    res.redirect('/peminjaman');
});

module.exports = router;