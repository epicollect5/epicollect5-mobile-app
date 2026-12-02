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
        expect(decoded).not.toContain('<img');
    });

    it('removes script tags from a decoded payload', () => {
        const decoded = utilsService.htmlDecode('&lt;script&gt;alert(1)&lt;/script&gt;&lt;p&gt;ok&lt;/p&gt;');

        expect(decoded).not.toContain('script');
        expect(decoded).toContain('<p>ok</p>');
    });

    it('unwraps anchors to their label text (no clickable links)', () => {
        const decoded = utilsService.htmlDecode('&lt;p&gt;See &lt;a href=&quot;https://epicollect5.example&quot;&gt;docs&lt;/a&gt; here&lt;/p&gt;');

        expect(decoded).toBe('<p>See docs here</p>');
        expect(decoded).not.toContain('<a');
        expect(decoded).not.toContain('href');
        expect(decoded).toContain('docs');
    });

    it('renders styling-only anchors (no href) as plain text', () => {
        const decoded = utilsService.htmlDecode('&lt;a&gt;highlighted&lt;/a&gt;');

        expect(decoded).toBe('highlighted');
    });

    it('drops base64 data-uri images entirely', () => {
        const decoded = utilsService.htmlDecode('&lt;p&gt;before&lt;/p&gt;&lt;img src=&quot;data:image/png;base64,iVBORw0KGgo=&quot;&gt;&lt;p&gt;after&lt;/p&gt;');

        expect(decoded).toBe('<p>before</p><p>after</p>');
        expect(decoded).not.toContain('<img');
        expect(decoded).not.toContain('data:');
    });

    it('drops hot-linked images entirely', () => {
        const decoded = utilsService.htmlDecode('&lt;p&gt;text&lt;/p&gt;&lt;img src=&quot;https://epicollect5.example/logo.png&quot;&gt;');

        expect(decoded).toBe('<p>text</p>');
        expect(decoded).not.toContain('logo.png');
    });

    it('keeps bare urls in text as inert plain text (no linkification)', () => {
        const decoded = utilsService.htmlDecode('&lt;p&gt;Visit https://epicollect5.example for info&lt;/p&gt;');

        expect(decoded).toBe('<p>Visit https://epicollect5.example for info</p>');
        expect(decoded).not.toContain('<a');
    });

    it('strips event handlers on svg elements too', () => {
        const decoded = utilsService.htmlDecode('&lt;svg onload=alert(1)&gt;&lt;/svg&gt;');

        expect(decoded).not.toContain('onload');
    });

    it('keeps normal formatting html and unwraps anchors to label text', () => {
        const encoded = '&lt;p&gt;&lt;strong&gt;hi&lt;/strong&gt;&lt;/p&gt;&lt;ul&gt;&lt;li&gt;a&lt;/li&gt;&lt;/ul&gt;&lt;a href="https://epicollect5.example"&gt;docs&lt;/a&gt;';
        const decoded = utilsService.htmlDecode(encoded);

        expect(decoded).toContain('<strong>hi</strong>');
        expect(decoded).toContain('<ul><li>a</li></ul>');
        expect(decoded).not.toContain('<a');
        expect(decoded).toContain('docs');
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

    //shapes found in the production READMEs but absent from the cases above:
    //one test per tag/attribute combination observed in the audit

    it('keeps br and u line formatting', () => {
        const decoded = utilsService.htmlDecode('&lt;p&gt;a&lt;br&gt;b&lt;/p&gt;&lt;u&gt;underline&lt;/u&gt;');

        expect(decoded).toBe('<p>a<br>b</p><u>underline</u>');
    });

    it('keeps font tags with size attributes', () => {
        //bushfire field-trip READMEs size headings with font tags
        const decoded = utilsService.htmlDecode('&lt;div class=&quot;paragraph&quot;&gt;&lt;font size=&quot;6&quot;&gt;Heading&lt;/font&gt;&lt;/div&gt;');

        expect(decoded).toBe('<div class="paragraph"><font size="6">Heading</font></div>');
    });

    it('keeps h3/h4 headings and tables', () => {
        const decoded = utilsService.htmlDecode('&lt;h3&gt;H3&lt;/h3&gt;&lt;h4&gt;H4&lt;/h4&gt;&lt;table&gt;&lt;tbody&gt;&lt;tr&gt;&lt;td&gt;cell&lt;/td&gt;&lt;/tr&gt;&lt;/tbody&gt;&lt;/table&gt;');

        expect(decoded).toBe('<h3>H3</h3><h4>H4</h4><table><tbody><tr><td>cell</td></tr></tbody></table>');
    });

    it('unwraps mailto anchors to their label text', () => {
        //sog-cliff-path-inspections and prediabetes readmes use mailto links
        const decoded = utilsService.htmlDecode('&lt;p&gt;Contact &lt;a href=&quot;mailto:aclms@gov.gg&quot;&gt;the team&lt;/a&gt;&lt;/p&gt;');

        expect(decoded).toBe('<p>Contact the team</p>');
    });

    it('unwraps anchors carrying target and rel attributes', () => {
        const decoded = utilsService.htmlDecode('&lt;a href=&quot;https://epicollect5.example&quot; target=&quot;_blank&quot; rel=&quot;noopener&quot;&gt;docs&lt;/a&gt;');

        expect(decoded).toBe('docs');
    });

    it('keeps &nbsp; entities rendering as non-breaking spaces', () => {
        //the formbuilder collapses runs of whitespace on save, single nbsp survives;
        //the sanitizer serializes U+00A0 back to the &nbsp; entity, v-html renders it
        const decoded = utilsService.htmlDecode('&lt;p&gt;word&nbsp;gap&lt;/p&gt;');

        expect(decoded).toBe('<p>word&nbsp;gap</p>');
    });

    it('keeps class and style attributes on Word pasted paragraphs', () => {
        //object-control readmes carry MsoListParagraph classes with inline styles
        const decoded = utilsService.htmlDecode(
            '&lt;p class=&quot;MsoListParagraph&quot; style=&quot;margin-left:22.5pt;&quot;&gt;&lt;b&gt;Item&lt;/b&gt;&lt;/p&gt;'
        );

        expect(decoded).toBe('<p class="MsoListParagraph" style="margin-left:22.5pt;"><b>Item</b></p>');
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
