import { parsePagination } from '@/lib/pagination';
import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/session';
import { db } from '@/lib/db';

export async function GET(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: 'Non autorisé' }, { status: 401 });
    }

    const sort = request.nextUrl.searchParams.get('sort');
    let pagination;
    try { pagination = parsePagination(request.nextUrl.searchParams); }
    catch { return NextResponse.json({ error: 'Page invalide' }, { status: 400 }); }
    const search = request.nextUrl.searchParams.get('search') || '';

    const where: Record<string, unknown> = { userId: user.id };
    if (search) {
      where.OR = [
        { phone: { contains: search } }, { postalCode: { contains: search } },
        { name: { contains: search, mode: 'insensitive' } },
        { company: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
        { city: { contains: search, mode: 'insensitive' } },
      ];
    }

    const clients = await db.client.findMany({
      where,
      orderBy: sort === 'name' ? [{name:'asc'}, {id:'asc'}] :
        sort === 'city' ? [{city:'asc'}, {name:'asc'}, {id:'asc'}] : [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: pagination.skip,
      take: pagination.take,
      select: {
        id: true,
        clientType: true,
        name: true,
        company: true,
        email: true,
        phone: true,
        address: true,
        addressComplement: true,
        postalCode: true,
        city: true,
        siret: true,
        notes: true,
        createdAt: true,
        updatedAt: true,
        _count: {
          select: { devis: true, invoices: true },
        },
      },
    });

    return NextResponse.json({ clients: clients.slice(0, pagination.pageSize), pagination: { page: pagination.page, hasNext: clients.length > pagination.pageSize } });
  } catch (error) {
    console.error('Clients GET error:', error);
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: 'Non autorisé' }, { status: 401 });
    }

    const body = await request.json();
    const { clientType, name, company, email, phone, address, addressComplement, postalCode, city, siret, notes } = body;

    if (!name || !email) {
      return NextResponse.json(
        { error: 'Le nom et l\'email sont requis' },
        { status: 400 }
      );
    }

    const normalizedClientType = clientType === 'business' ? 'business' : 'consumer';

    const client = await db.client.create({
      data: {
        userId: user.id,
        clientType: normalizedClientType,
        name,
        company: company || null,
        email,
        phone: phone || null,
        address: address || null,
        addressComplement: addressComplement || null,
        postalCode: postalCode || null,
        city: city || null,
        siret: siret || null,
        notes: notes || null,
      },
    });

    return NextResponse.json({ client }, { status: 201 });
  } catch (error) {
    console.error('Clients POST error:', error);
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 });
  }
}
