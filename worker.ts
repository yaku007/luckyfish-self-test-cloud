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
      // ==========================================
      // البحث الحقيقي (Plutus Brute Force)
      // ==========================================
      if (url.pathname === '/api/scan') {
        const startHex = url.searchParams.get('start');
        const endHex = url.searchParams.get('end');
        const addressesStr = url.searchParams.get('addresses');

        if (!startHex || !endHex || !addressesStr) {
          return new Response(JSON.stringify({ 
            success: false, 
            error: 'Missing parameters: start, end, addresses' 
          }), {
            status: 400,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }

        // تحويل العناوين لـ Set
        const addresses = new Set(addressesStr.split(','));

        // تشغيل الكود الحقيقي
        const match = await runPlutus({
          startHex,
          endHex,
          addresses,
          yieldEvery: 5000, // إعطاء فرصة للـ CPU
        });

        return new Response(JSON.stringify({
          success: true,
          match: match || null, // النتيجة (الـ Address + Private Key)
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
