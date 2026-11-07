import zipfile, re, shutil

SRC = 'School-Portal-Presentation-v2.pptx'
ANIMATED_SLIDES = {1, 15}  # first cover + closing cover: staggered entrances

def shape_ids(xml):
    """real shape ids in document order (skip the slide root group, id=1, empty name)"""
    return [int(m.group(1)) for m in re.finditer(r'<p:cNvPr id="(\d+)" name="([^"]+)"', xml) if m.group(1) != '1']

def fade_effect(spid, ids, delay_ms):
    """canonical PowerPoint 'fade, start after previous' chain — oldest-version compatible"""
    a, b, c, d = ids
    return (f'<p:par><p:cTn id="{a}" fill="hold">'
            f'<p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>'
            f'<p:par><p:cTn id="{b}" presetID="10" presetClass="entr" presetSubtype="0" fill="hold" grpId="0" nodeType="afterEffect">'
            f'<p:stCondLst><p:cond delay="{delay_ms}"/></p:stCondLst><p:childTnLst>'
            f'<p:set><p:cBhvr><p:cTn id="{c}" dur="1" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst></p:cTn>'
            f'<p:tgtEl><p:spTgt spid="{spid}"/></p:tgtEl><p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr>'
            f'<p:to><p:strVal val="visible"/></p:to></p:set>'
            f'<p:animEffect transition="in" filter="fade"><p:cBhvr><p:cTn id="{d}" dur="700"/>'
            f'<p:tgtEl><p:spTgt spid="{spid}"/></p:tgtEl></p:cBhvr></p:animEffect>'
            f'</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par>')


def timing_xml(groups):
    """every effect is a sibling 'after previous' step in the main sequence —
    the exact structure PowerPoint itself writes, safe on old versions"""
    nid = [2]
    def nxt():
        nid[0] += 1
        return nid[0]
    steps = []
    for gi, group in enumerate(groups):
        delay = 0 if gi == 0 else 400
        effects = ''.join(fade_effect(spid, [nxt() for _ in range(4)], delay) for spid in group)
        steps.append(
            f'<p:par><p:cTn id="{nxt()}" fill="hold">'
            f'<p:stCondLst><p:cond delay="0"/></p:stCondLst>'
            f'<p:childTnLst>{effects}</p:childTnLst>'
            f'</p:cTn></p:par>'
        )
    return ('<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot">'
            '<p:childTnLst><p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq">'
            '<p:childTnLst>' + ''.join(steps) + '</p:childTnLst></p:cTn>'
            '<p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst>'
            '<p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst>'
            '</p:seq></p:childTnLst></p:cTn></p:par></p:tnLst></p:timing>')


TRANSITION = '<p:transition spd="med"><p:fade/></p:transition>'

tmp = SRC + '.tmp'
zin = zipfile.ZipFile(SRC, 'r')
zout = zipfile.ZipFile(tmp, 'w', zipfile.ZIP_DEFLATED)
entries = sorted(zin.namelist(), key=lambda n: (n != '[Content_Types].xml', n))
slide_re = re.compile(r'ppt/slides/slide(\d+)\.xml$')
for name in entries:
    data = zin.read(name)
    m = slide_re.search(name)
    if m:
        num = int(m.group(1))
        xml = data.decode('utf-8')
        if '</p:cSld>' in xml and '<p:transition' not in xml:
            xml = xml.replace('</p:cSld>', '</p:cSld>' + TRANSITION, 1)
        if num in ANIMATED_SLIDES and '<p:timing>' not in xml:
            ids = shape_ids(xml)
            groups = [[i] for i in ids]  # icon, title, subtitle, tagline — one by one
            xml = xml.replace('</p:sld>', timing_xml(groups) + '</p:sld>')
        data = xml.encode('utf-8')
    zout.writestr(name, data)
zout.close()
zin.close()
shutil.move(tmp, SRC)
print('animations injected: slides', sorted(ANIMATED_SLIDES), '| fade transitions on all slides')
