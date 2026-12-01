const express = require('express');
const router = express.Router();
const db = require('../db');

function ambilInputBuku(body) {
    return {
        id_buku: (body.id_buku || '').trim().toUpperCase(),
        judul: (body.judul || '').trim(),
        pengarang: (body.pengarang || '').trim(),
        penerbit: (body.penerbit || '').trim(),
        tahun_terbit: (body.tahun_terbit || '').trim(),
        stok: (body.stok || '').trim()
    };
}

function validasiBuku(buku) {
    const errors = [];
    if (!/^B\d{3}$/.test(buku.id_buku)) {
        errors.push('ID buku harus berformat Bxxx, contoh B008.');
    }
    if (!buku.judul) {
        errors.push('Judul wajib diisi.');
    }
    if (!buku.pengarang) {
        errors.push('Pengarang wajib diisi.');
    }
    if (buku.tahun_terbit !== '') {
        if (!/^\d+$/.test(buku.tahun_terbit)) {
            errors.push('Tahun terbit harus berupa angka.');
        } else {
            const tahun = parseInt(buku.tahun_terbit, 10);
            if (tahun < 1900 || tahun > 2100) {
                errors.push('Tahun terbit harus antara 1900 sampai 2100.');
            }
        }
    }
    if (buku.stok === '' || !/^-?\d+$/.test(buku.stok) || parseInt(buku.stok, 10) < 0) {
        errors.push('Stok harus berupa angka 0 atau lebih.');
    }
    return errors;
}

function paramBuku(buku) {
    return [
        buku.id_buku,
        buku.judul,
        buku.pengarang,
        buku.penerbit || null,
        buku.tahun_terbit !== '' ? parseInt(buku.tahun_terbit, 10) : null,
        parseInt(buku.stok, 10)
    ];
}

// Daftar & pencarian buku
router.get('/', async (req, res, next) => {
    try {
        const q = (req.query.q || '').trim();
        let daftar;
        if (q) {
            const like = `%${q}%`;
            [daftar] = await db.query(
                'SELECT * FROM buku WHERE judul LIKE ? OR pengarang LIKE ? ORDER BY id_buku',
                [like, like]
            );
        } else {
            [daftar] = await db.query('SELECT * FROM buku ORDER BY id_buku');
        }
        res.render('buku/index', { title: 'Data Buku', daftar, q });
    } catch (err) {
        next(err);
    }
});

// Form tambah buku
router.get('/tambah', (req, res) => {
    const buku = { id_buku: '', judul: '', pengarang: '', penerbit: '', tahun_terbit: '', stok: '0' };
    res.render('buku/form', { title: 'Tambah Buku', buku, errors: [], mode: 'tambah' });
});

// Proses tambah buku
router.post('/tambah', async (req, res, next) => {
    const buku = ambilInputBuku(req.body);
    const errors = validasiBuku(buku);

    if (errors.length === 0) {
        try {
            await db.query(
                `INSERT INTO buku (id_buku, judul, pengarang, penerbit, tahun_terbit, stok)
                 VALUES (?, ?, ?, ?, ?, ?)`,
                paramBuku(buku)
            );
            req.flash('success', 'Buku berhasil ditambahkan.');
            return res.redirect('/buku');
        } catch (err) {
            if (err.errno === 1062 || err.code === 'ER_DUP_ENTRY') {
                errors.push('ID buku sudah digunakan.');
            } else {
                return next(err);
            }
        }
    }

    res.render('buku/form', { title: 'Tambah Buku', buku, errors, mode: 'tambah' });
});

// Form edit buku
router.get('/:id_buku/edit', async (req, res, next) => {
    try {
        const { id_buku } = req.params;
        const [rows] = await db.query('SELECT * FROM buku WHERE id_buku = ?', [id_buku]);
        if (rows.length === 0) {
            req.flash('warning', 'Buku tidak ditemukan.');
            return res.redirect('/buku');
        }

        const row = rows[0];
        const buku = {
            id_buku: row.id_buku,
            judul: row.judul,
            pengarang: row.pengarang,
            penerbit: row.penerbit || '',
            tahun_terbit: row.tahun_terbit === null ? '' : String(row.tahun_terbit),
            stok: String(row.stok)
        };
        res.render('buku/form', { title: 'Edit Buku', buku, errors: [], mode: 'edit' });
    } catch (err) {
        next(err);
    }
});

// Proses edit buku
router.post('/:id_buku/edit', async (req, res, next) => {
    const { id_buku } = req.params;
    const buku = ambilInputBuku(req.body);
    buku.id_buku = id_buku;
    const errors = validasiBuku(buku);

    if (errors.length === 0) {
        try {
            await db.query(
                `UPDATE buku
                 SET judul = ?, pengarang = ?, penerbit = ?, tahun_terbit = ?, stok = ?
                 WHERE id_buku = ?`,
                [
                    buku.judul,
                    buku.pengarang,
                    buku.penerbit || null,
                    buku.tahun_terbit !== '' ? parseInt(buku.tahun_terbit, 10) : null,
                    parseInt(buku.stok, 10),
                    id_buku
                ]
            );
            req.flash('success', 'Data buku berhasil diperbarui.');
            return res.redirect('/buku');
        } catch (err) {
            return next(err);
        }
    }

    res.render('buku/form', { title: 'Edit Buku', buku, errors, mode: 'edit' });
});

// Hapus buku
router.post('/:id_buku/hapus', async (req, res, next) => {
    const { id_buku } = req.params;
    try {
        const [result] = await db.query('DELETE FROM buku WHERE id_buku = ?', [id_buku]);
        if (result.affectedRows > 0) {
            req.flash('success', `Buku ${id_buku} berhasil dihapus.`);
        } else {
            req.flash('warning', 'Buku tidak ditemukan.');
        }
    } catch (err) {
        if (err.errno === 1451 || err.code === 'ER_ROW_IS_REFERENCED_2') {
            req.flash('danger', 'Buku tidak dapat dihapus karena memiliki riwayat peminjaman.');
        } else {
            return next(err);
        }
    }
    res.redirect('/buku');
});

module.exports = router;