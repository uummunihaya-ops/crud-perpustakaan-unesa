import re
import pymysql
from flask import Blueprint, flash, redirect, render_template, request, url_for
from db import get_db

bp = Blueprint('buku', __name__, url_prefix='/buku')


def ambil_input_buku(form):
    return {
        'id_buku': form.get('id_buku', '').strip().upper(),
        'judul': form.get('judul', '').strip(),
        'pengarang': form.get('pengarang', '').strip(),
        'penerbit': form.get('penerbit', '').strip(),
        'tahun_terbit': form.get('tahun_terbit', '').strip(),
        'stok': form.get('stok', '').strip(),
    }


def validasi_buku(buku):
    errors = []
    if not re.match(r'^B\d{3}$', buku['id_buku']):
        errors.append('ID buku harus berformat Bxxx, contoh B008.')
    if not buku['judul']:
        errors.append('Judul wajib diisi.')
    if not buku['pengarang']:
        errors.append('Pengarang wajib diisi.')
    if buku['tahun_terbit'] != '':
        try:
            tahun = int(buku['tahun_terbit'])
            if tahun < 1900 or tahun > 2100:
                errors.append('Tahun terbit harus antara 1900 sampai 2100.')
        except ValueError:
            errors.append('Tahun terbit harus berupa angka.')
    try:
        stok = int(buku['stok'])
        if stok < 0:
            errors.append('Stok harus berupa angka 0 atau lebih.')
    except ValueError:
        errors.append('Stok harus berupa angka 0 atau lebih.')
    return errors


def param_buku(buku):
    return {
        'id': buku['id_buku'],
        'judul': buku['judul'],
        'pengarang': buku['pengarang'],
        'penerbit': buku['penerbit'] or None,
        'tahun': int(buku['tahun_terbit']) if buku['tahun_terbit'] != '' else None,
        'stok': int(buku['stok']),
    }


@bp.route('/')
def index():
    q = request.args.get('q', '').strip()
    db = get_db()
    with db.cursor() as cur:
        if q:
            like = f'%{q}%'
            cur.execute(
                "SELECT * FROM buku WHERE judul LIKE %s OR pengarang LIKE %s ORDER BY id_buku",
                (like, like),
            )
        else:
            cur.execute("SELECT * FROM buku ORDER BY id_buku")
        daftar = cur.fetchall()
    return render_template('buku/index.html', daftar=daftar, q=q)


@bp.route('/tambah', methods=['GET', 'POST'])
def tambah():
    buku = {'id_buku': '', 'judul': '', 'pengarang': '', 'penerbit': '', 'tahun_terbit': '', 'stok': '0'}
    errors = []

    if request.method == 'POST':
        buku = ambil_input_buku(request.form)
        errors = validasi_buku(buku)
        if not errors:
            db = get_db()
            try:
                with db.cursor() as cur:
                    cur.execute(
                        """INSERT INTO buku (id_buku, judul, pengarang, penerbit, tahun_terbit, stok)
                           VALUES (%(id)s, %(judul)s, %(pengarang)s, %(penerbit)s, %(tahun)s, %(stok)s)""",
                        param_buku(buku),
                    )
                db.commit()
                flash('Buku berhasil ditambahkan.', 'success')
                return redirect(url_for('buku.index'))
            except pymysql.IntegrityError as e:
                db.rollback()
                if e.args[0] == 1062:
                    errors.append('ID buku sudah digunakan.')
                else:
                    raise

    return render_template('buku/form.html', buku=buku, errors=errors, mode='tambah')


@bp.route('/<id_buku>/edit', methods=['GET', 'POST'])
def edit(id_buku):
    db = get_db()
    with db.cursor() as cur:
        cur.execute("SELECT * FROM buku WHERE id_buku = %s", (id_buku,))
        row = cur.fetchone()

    if not row:
        flash('Buku tidak ditemukan.', 'warning')
        return redirect(url_for('buku.index'))

    buku = {
        'id_buku': row['id_buku'],
        'judul': row['judul'],
        'pengarang': row['pengarang'],
        'penerbit': row['penerbit'] or '',
        'tahun_terbit': '' if row['tahun_terbit'] is None else str(row['tahun_terbit']),
        'stok': str(row['stok']),
    }
    errors = []

    if request.method == 'POST':
        buku = ambil_input_buku(request.form)
        buku['id_buku'] = id_buku
        errors = validasi_buku(buku)
        if not errors:
            with db.cursor() as cur:
                cur.execute(
                    """UPDATE buku
                       SET judul = %(judul)s, pengarang = %(pengarang)s, penerbit = %(penerbit)s,
                           tahun_terbit = %(tahun)s, stok = %(stok)s
                       WHERE id_buku = %(id)s""",
                    param_buku(buku),
                )
            db.commit()
            flash('Data buku berhasil diperbarui.', 'success')
            return redirect(url_for('buku.index'))

    return render_template('buku/form.html', buku=buku, errors=errors, mode='edit')


@bp.route('/<id_buku>/hapus', methods=['POST'])
def hapus(id_buku):
    db = get_db()
    try:
        with db.cursor() as cur:
            cur.execute("DELETE FROM buku WHERE id_buku = %s", (id_buku,))
            terhapus = cur.rowcount
        db.commit()
        if terhapus > 0:
            flash(f'Buku {id_buku} berhasil dihapus.', 'success')
        else:
            flash('Buku tidak ditemukan.', 'warning')
    except pymysql.IntegrityError as e:
        db.rollback()
        if e.args[0] == 1451:
            flash('Buku tidak dapat dihapus karena memiliki riwayat peminjaman.', 'danger')
        else:
            raise
    return redirect(url_for('buku.index'))