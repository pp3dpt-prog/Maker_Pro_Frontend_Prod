// PP3D — Clips de bobine para filamento 1,75 mm (conjunto de 4 tamanhos)
// Prende na aba da bobine e segura a ponta do filamento. Imprimir deitado, sem suportes, PLA ou PETG.
// Design original PP3D.pt — uso pessoal livre.
$fn = 48;
H = 10;          // altura (largura do clip)
w = 3.0;         // parede
B = 8.5;         // espessura das costas (onde vai o texto)
L = 20;          // comprimento das pernas
fil = 2.0;       // furo do filamento (1,75 mm)
fenda = 1.45;    // fenda para encaixar o filamento

module perfil(g) {
  difference() {
    union() {
      // U que agarra a aba da bobine (abertura g)
      difference() {
        square([g + 2*w, L + B]);
        translate([w, -0.01]) square([g, L]);
      }
      // ressaltos de aperto nas pontas
      translate([w, 2.5]) circle(r = 0.7);
      translate([w + g, 2.5]) circle(r = 0.7);
      // patilha do filamento, por cima do U
      translate([0, L + B - 0.01]) hull() {
        square([g + 2*w, 0.1]);
        translate([(g + 2*w)/2, 6]) circle(r = 4.2);
      }
    }
    // furo + fenda do filamento
    translate([(g + 2*w)/2, L + B + 6]) {
      circle(d = fil);
      translate([-fenda/2, 0]) square([fenda, 6]);
    }
  }
}

module clip(g, etiqueta) {
  difference() {
    linear_extrude(H) perfil(g);
    // texto gravado na face de cima, nas costas do clip
    translate([(g + 2*w)/2, L + B*0.68, H - 0.6])
      linear_extrude(1) text("PP3D", size = 1.9, font = "Liberation Sans:style=Bold", halign = "center", valign = "center");
    translate([(g + 2*w)/2, L + B*0.25, H - 0.6])
      linear_extrude(1) text(str(etiqueta, " mm"), size = 2.0, font = "Liberation Sans:style=Bold", halign = "center", valign = "center");
  }
}

gaps = [2.8, 3.8, 4.8, 5.8];         // abas de 3, 4, 5 e 6 mm (aperto de 0,2 mm)
nomes = ["3", "4", "5", "6"];
for (i = [0:3]) translate([i * 17, 0, 0]) clip(gaps[i], nomes[i]);
