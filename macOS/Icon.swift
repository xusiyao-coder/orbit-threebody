import Foundation
import CoreGraphics
import ImageIO
import UniformTypeIdentifiers

// Original vector icon. Render every iconset size directly in the sRGB space.
let rgb = CGColorSpace(name: CGColorSpace.sRGB)!
func color(_ hex: Int, _ alpha: CGFloat = 1) -> CGColor {
    let v = [16, 8, 0].map { CGFloat((hex >> $0) & 255) / 255.0 }
    return CGColor(colorSpace: rgb, components: v + [alpha])!
}
func gradient(_ colors: [CGColor], _ stops: [CGFloat]? = nil) -> CGGradient {
    CGGradient(colorsSpace: rgb, colors: colors as CFArray, locations: stops)!
}
func draw(size: Int, url: URL) {
    let ctx = CGContext(data: nil, width: size, height: size, bitsPerComponent: 8, bytesPerRow: size*4,
                      space: rgb, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
    let sc = CGFloat(size)/1024
    ctx.scaleBy(x: sc, y: sc)
    let bounds = CGRect(x: 100, y: 100, width: 824, height: 824)
    let tile = CGPath(roundedRect: bounds, cornerWidth: 189, cornerHeight: 189, transform: nil)
    ctx.saveGState()
    ctx.setShadow(offset: CGSize(width: 0, height: -13*sc), blur: 23*sc, color: color(0x010720, 0.35))
    ctx.setFillColor(color(0x07121f));ctx.addPath(tile);ctx.fillPath()
    ctx.restoreGState()
    ctx.addPath(tile);ctx.clip()
    ctx.drawLinearGradient(gradient([color(0x233751),color(0x101a32),color(0x060e1c)], [0,0.46,1]),
                           start: CGPoint(x: 194,y: 924), end: CGPoint(x: 754,y: 96), options: [.drawsAfterEndLocation,.drawsBeforeStartLocation])
    func glow(_ pos: CGPoint,_ radius: CGFloat,_ hue: Int,_ opacity: CGFloat) {
        ctx.drawRadialGradient(gradient([color(hue,opacity),color(hue,0)]), startCenter:pos, startRadius:0,
                               endCenter:pos, endRadius:radius, options:[])
    }
    glow(CGPoint(x: 253,y: 697),335,0x536cff,0.3)
    glow(CGPoint(x: 657,y: 302),343,0x14edc3,0.17)
    ctx.addPath(tile);ctx.setLineWidth(8);ctx.setStrokeColor(color(0x9ecbf7,0.23));ctx.strokePath()
    ctx.translateBy(x: 512, y: 512)
    ctx.rotate(by: 32 * .pi / 180)
    let arc = CGPath(ellipseIn: CGRect(x: -369,y: -119,width: 738,height: 238), transform:nil)
    let ring = CGPath(ellipseIn: CGRect(x: -242,y: -242,width: 484,height: 484), transform:nil)
    func line(_ path: CGPath, _ width: CGFloat,_ colors:[CGColor]){
        ctx.saveGState()
        ctx.addPath(path);ctx.setLineWidth(width);ctx.replacePathWithStrokedPath();ctx.clip()
        ctx.drawLinearGradient(gradient(colors), start: CGPoint(x:-340,y:75), end:CGPoint(x:340,y:-105), options:[.drawsAfterEndLocation,.drawsBeforeStartLocation])
        ctx.restoreGState()
    }
    let boost:CGFloat = size < 48 ? 9 : 0
    let orbit = [color(0x8179fc),color(0xe6eaff),color(0x95abff)]
    line(arc, 33+boost, orbit)
    line(ring, 87+boost, [color(0x142244),color(0x0a1f31)])
    line(ring, 53+boost, [color(0x8bd6ff),color(0x9ffff1),color(0x24dbc7)])
    ctx.saveGState()
    ctx.clip(to: CGRect(x:-415,y:-188,width:830,height:180))
    line(arc, 61+boost, [color(0x131e3d),color(0x091829)])
    line(arc, 33+boost, orbit)
    ctx.restoreGState()
    ctx.rotate(by: -32 * .pi / 180)
    func star(_ x:CGFloat, _ y:CGFloat, _ r: CGFloat, _ hi:Int, _ mid:Int, _ low:Int) {
        let center=CGPoint(x:x,y:y)
        let radius=r+boost
        glow(center, radius*2.4, mid,0.46)
        ctx.setFillColor(color(0x0c1526))
        ctx.fillEllipse(in:CGRect(x:x-radius-12,y:y-radius-12,width:2*radius+24,height:2*radius+24))
        ctx.saveGState()
        ctx.addEllipse(in: CGRect(x:x-radius, y:y-radius, width:radius*2, height:radius*2));ctx.clip()
        ctx.drawRadialGradient(gradient([color(0xffffff),color(hi),color(mid),color(low)],[0,0.24,0.61,1]),
          startCenter:CGPoint(x:x-radius*0.34,y:y+radius*0.39),startRadius:0,endCenter:center,endRadius:radius*1.12,options:[.drawsAfterEndLocation])
        ctx.restoreGState()
    }
    star(-194,145,52,0xd3cfff,0x9587ff,0x5746cf)
    star(214,113,65,0xffefb0,0xffab59,0xf05a27)
    star(-32,-240,50,0xbcfff1,0x46f6d7,0x009d99)
    let dest = CGImageDestinationCreateWithURL(url as CFURL,UTType.png.identifier as CFString,1,nil)!
    CGImageDestinationAddImage(dest,ctx.makeImage()!,nil)
    precondition(CGImageDestinationFinalize(dest))
}
let folder=URL(fileURLWithPath: CommandLine.arguments[1])
for s in [16,32,128,256,512] {
    for k in 1...2 {
        let name="icon_\(s)x\(s)"+(k==2 ? "@2x" : "")+".png"
        draw(size:s*k, url:folder.appendingPathComponent(name))
    }
}
