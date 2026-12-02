import { runPlutus } from './plutus-self-test';

export interface Env {
  // هنا ممكن تحط أي متغيرات بيئة (Environment Variables) إلا احتجت
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    // 1. إعدادات CORS باش الصفحة تقدر تصيفط طلبات للـ Worker
    const corsHeaders = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    };

    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: corsHeaders });
    }

    try {
      // 2. قراءة البيانات من الرابط (URL)
      const url = new URL(request.url);
      const startHex = url.searchParams.get('start');
      const endHex = url.searchParams.get('end');
      const addressesStr = url.searchParams.get('addresses');

      // 3. التحقق من أن كل البيانات موجودة
      if (!startHex || !endHex || !addressesStr) {
        return new Response(JSON.stringify({ 
          success: false, 
          error: 'Missing parameters: start, end, and addresses are required.' 
        }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      // 4. تحويل العناوين من String لـ Set
      const addresses = new Set(addressesStr.split(','));

      // 5. تشغيل Plutus (بـ Point Addition)
      // yieldEvery: 5000 باش الـ Worker يعطي فرصة للـ Event Loop وما يتقتلش
      const match = await runPlutus({
        startHex,
        endHex,
        addresses,
        yieldEvery: 5000,
        onProgress: (progress) => {
          // ممكن تسجل التقدم فـ Cloudflare Logs (تظهر ليك فـ الداشبورد)
          console.log(`Scanning... ${progress.keysPerSec} keys/sec | Key: ${progress.currentKey}`);
        },
      });

      // 6. إرجاع النتيجة
      return new Response(JSON.stringify({
        success: true,
        match: match || null,
        scannedRange: `${startHex} → ${endHex}`,
        totalAddresses: addresses.size,
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });

    } catch (error: any) {
      // 7. معالجة الأخطاء
      console.error('Worker Error:', error);
      return new Response(JSON.stringify({
        success: false,
        error: error.message || 'Unknown error occurred',
      }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
  },
};
