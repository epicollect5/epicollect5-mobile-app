import {describe, it, expect} from 'vitest';
import {utilsService} from '@/services/utilities/utils-service';

//README questions are stored entity-encoded and rendered via v-html after
//htmlDecode: the decode must return the whole content, and the result must
//be safe to inject (no scripts, no event handlers, no javascript: urls)
describe('utilsService.htmlDecode', () => {

    it('decodes entity-encoded markup and keeps all of it', () => {
        const decoded = utilsService.htmlDecode('&lt;h1&gt;Title&lt;/h1&gt;&lt;p&gt;Some text&lt;/p&gt;');

        expect(decoded).toContain('<h1>Title</h1>');
        expect(decoded).toContain('<p>Some text</p>');
    });

    it('keeps the whole content when the stored value mixes raw and encoded markup', () => {
        //the old implementation kept only childNodes[0] and dropped the rest
        const decoded = utilsService.htmlDecode('<b>bold</b>&lt;p&gt;text&lt;/p&gt;');

        expect(decoded).toContain('bold');
        expect(decoded).toContain('<p>text</p>');
    });

    it('strips event handlers from a decoded payload', () => {
        const decoded = utilsService.htmlDecode('&lt;img src=x onerror=alert(1)&gt;');

        expect(decoded).not.toContain('onerror');
        expect(decoded).toContain('<img');
    });

    it('removes script tags from a decoded payload', () => {
        const decoded = utilsService.htmlDecode('&lt;script&gt;alert(1)&lt;/script&gt;&lt;p&gt;ok&lt;/p&gt;');

        expect(decoded).not.toContain('script');
        expect(decoded).toContain('<p>ok</p>');
    });

    it('removes javascript: urls', () => {
        const decoded = utilsService.htmlDecode('&lt;a href="javascript:alert(1)"&gt;link&lt;/a&gt;');

        expect(decoded).not.toContain('javascript:');
    });

    it('strips event handlers on svg elements too', () => {
        const decoded = utilsService.htmlDecode('&lt;svg onload=alert(1)&gt;&lt;/svg&gt;');

        expect(decoded).not.toContain('onload');
    });

    it('keeps normal formatting html untouched', () => {
        const encoded = '&lt;p&gt;&lt;strong&gt;hi&lt;/strong&gt;&lt;/p&gt;&lt;ul&gt;&lt;li&gt;a&lt;/li&gt;&lt;/ul&gt;&lt;a href="https://epicollect5.example"&gt;docs&lt;/a&gt;';
        const decoded = utilsService.htmlDecode(encoded);

        expect(decoded).toContain('<strong>hi</strong>');
        expect(decoded).toContain('<ul><li>a</li></ul>');
        expect(decoded).toContain('href="https://epicollect5.example"');
    });

    it('returns an empty string for empty input', () => {
        expect(utilsService.htmlDecode('')).toBe('');
    });

    //the shapes below are fixtures taken from the production README audit
    //(scripts/projects/legacy_readme.flat.csv): they lock in what the 2,984
    //real-world rendering diffs actually are, so a DOMPurify upgrade cannot
    //silently change what users see. Production wording is replaced with
    //dummy text; only the structure is kept.

    it('strips Google-Translate artifacts but keeps the formatted content', () => {
        //headings re-exported through Google Translate carry _mst* attributes
        const decoded = utilsService.htmlDecode(
            '&lt;p _msttexthash=&quot;71643&quot; _msthash=&quot;998&quot;&gt;3. SAMPLE&lt;/p&gt;'
        );

        expect(decoded).toBe('<p>3. SAMPLE</p>');
    });

    it('strips Word o:p remnants while keeping class and lang attributes', () => {
        //READMEs pasted from Word keep their classes but lose the o:p junk
        const decoded = utilsService.htmlDecode(
            '&lt;p class=&quot;MsoNormal&quot;&gt;&lt;span lang=&quot;EN-US&quot;&gt;Contoh teks uji&lt;o:p&gt;&lt;/o:p&gt;&lt;/span&gt;&lt;/p&gt;'
        );

        expect(decoded).toBe('<p class="MsoNormal"><span lang="EN-US">Contoh teks uji</span></p>');
    });

    it('strips MS Office conditional comments and their XML payload', () => {
        //a whole Word export header inside an encoded comment
        const decoded = utilsService.htmlDecode(
            '&lt;p&gt; &lt;!--[if gte mso 9]&gt;&lt;xml&gt;&lt;o:OfficeDocumentSettings&gt;&lt;o:AllowPNG/&gt;&lt;/o:OfficeDocumentSettings&gt;&lt;/xml&gt;&lt;![endif]--&gt;&lt;/p&gt;&lt;p&gt;Question text&lt;/p&gt;'
        );

        expect(decoded).not.toContain('mso');
        expect(decoded).not.toContain('OfficeDocumentSettings');
        expect(decoded).toContain('<p>Question text</p>');
    });

    it('decodes an encoded ampersand to a single & that renders the same', () => {
        //both the old and the new output display an ampersand in v-html
        const decoded = utilsService.htmlDecode('SECTION: B.2 Sample Group &amp; Notes');

        expect(decoded).toBe('SECTION: B.2 Sample Group & Notes');
    });

    //one case per script found in the production READMEs (Latin scripts are
    //exercised by the rest of this spec): dummy wording, same structure
    it.each([
        ['devanagari', 'परीक्षण वाक्य'],
        ['hangul', '테스트 문장'],
        ['sinhala', 'පරීක්ෂණ පෙළ'],
        ['arabic', 'جملة تجريبية'],
        ['tamil', 'சோதனை வாக்கியம்'],
        ['ethiopic', 'ሙከራ ፅሑፍ'],
        ['thai', 'ประโยคทดสอบ'],
        ['bengali', 'পরীক্ষার বাক্য'],
        ['cyrillic', 'Тестово изречение'],
        ['hebrew', 'משפט בדיקה'],
        ['khmer', 'សាកល្បង'],
        ['myanmar', 'စမ်းသပ်ခြင်း'],
        ['lao', 'ການທົດສອບ'],
        ['han', '测试文本'],
        ['georgian', 'ტესტის ტექსტი'],
        ['greek', 'Δοκιμαστικό κείμενο'],
        ['hiragana', 'てすとぶんしょう'],
        ['tibetan', 'བོད་སྐད་'],
        ['katakana', 'テスト'],
        ['armenian', 'թեստային տեքստ']
    ])('decodes %s text byte-faithful', (script, dummyText) => {
        const decoded = utilsService.htmlDecode('&lt;p&gt;' + dummyText + '&lt;/p&gt;');

        expect(decoded).toBe('<p>' + dummyText + '</p>');
    });
});
