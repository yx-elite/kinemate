import { describe, expect, it } from "vitest";
import { stepProgram } from "./step-header.ts";

const header = (fileName: string) => `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION((''),'2;1');\n${fileName}\nFILE_SCHEMA(('AUTOMOTIVE_DESIGN'));\nENDSEC;\nDATA;\n`;

describe("stepProgram", () => {
  it("reads the program from a header with comments, lists and line breaks, as Inventor writes it", () => {
    const text = header(`FILE_NAME(
/* name */ 'EA.00 - CONVEYOR, (left) @2915.stp',
/* time_stamp */ '2026-12-04T10:58:52+08:00',
/* author */ ('p3170','someone, else'),
/* organization */ (''),
/* preprocessor_version */ 'ST-DEVELOPER v20',
/* originating_system */ 'Autodesk Inventor 2025',
/* authorisation */ '');`);
    expect(stepProgram(text)).toBe("Autodesk Inventor 2025");
  });

  it("reads a program on one line, with a quote written twice", () => {
    expect(stepProgram(header("FILE_NAME('a.step','2026',(''),(''),'pre','Bob''s CAD','');"))).toBe("Bob's CAD");
  });

  it("finds none when the program is empty, the header has no FILE_NAME, or it is cut short", () => {
    expect(stepProgram(header("FILE_NAME('a.step','2026',(''),(''),'pre','','');"))).toBeUndefined();
    expect(stepProgram(header(""))).toBeUndefined();
    expect(stepProgram("ISO-10303-21;\nHEADER;\nFILE_NAME('a.step','2026',('")).toBeUndefined();
  });

  it("never reads a FILE_NAME from the data after the header", () => {
    expect(stepProgram(`${header("")}#1=X('FILE_NAME(''a'',''b'',(),(),''c'',''Fake'','''')');`)).toBeUndefined();
  });
});
