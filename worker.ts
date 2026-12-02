import { runPlutus } from './plutus-self-test';

export interface Env {}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const corsHeaders = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    };

    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: corsHeaders });
    }

    const url = new URL(request.url);

    try {
      // 🛠️ كنستقبلو طلبات POST فـ /api/scan
      if (url.pathname === '/api/scan' && request.method === 'POST') {
        const body: any = await request.json();
        const startHex = body.start;
        const endHex = body.end;
        const addressesStr = body.addresses;

        if (!startHex || !endHex || !addressesStr) {
          return new Response(JSON.stringify({ 
            success: false, 
            error: 'Missing parameters: start, end, addresses' 
          }), {
            status: 400,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }

        const addresses = new Set(addressesStr);

        // تشغيل البحث
        const match = await runPlutus({
          startHex,
          endHex,
          addresses,
          yieldEvery: 2000, 
        });

        return new Response(JSON.stringify({
          success: true,
          match: match || null,
        }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      return new Response('Not Found', { status: 404, headers: corsHeaders });

    } catch (error: any) {
      return new Response(JSON.stringify({ 
        success: false, 
        error: error.message 
      }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
  },
};
