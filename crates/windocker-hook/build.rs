fn main() {
    println!("cargo:rerun-if-changed=build.rs");
    let mut resources = winresource::WindowsResource::new();
    // The DLL is loaded into other programs: complete publisher details, as
    // on windocker.exe, are what antivirus heuristics expect (issue #82), and
    // code signing checks that every signed file names the same product.
    resources.set("ProductName", "Windocker");
    resources.set("FileDescription", "Windocker genie minimize hook");
    resources.set("CompanyName", "Windocker");
    resources.set(
        "LegalCopyright",
        "Copyright (c) 2026 Windocker contributors",
    );
    resources.set("OriginalFilename", "windocker_hook.dll");
    resources.set("InternalName", "windocker_hook");
    if let Err(error) = resources.compile() {
        println!("cargo:warning=no se pudieron incrustar los recursos: {error}");
    }
}
