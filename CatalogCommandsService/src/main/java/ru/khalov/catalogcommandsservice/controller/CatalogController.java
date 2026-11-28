package ru.khalov.catalogcommandsservice.controller;

import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import ru.khalov.catalogcommandsservice.dto.request.CreateProductRequest;
import ru.khalov.catalogcommandsservice.dto.request.UpdateProductRequest;
import ru.khalov.catalogcommandsservice.dto.response.CreateProductResponse;
import ru.khalov.catalogcommandsservice.dto.response.UpdateProductResponse;
import ru.khalov.catalogcommandsservice.service.ProductService;

@RestController
@RequiredArgsConstructor
@RequestMapping("/catalog")
public class CatalogController {

    private final ProductService productService;

    @PostMapping
    public ResponseEntity<CreateProductResponse> create(@AuthenticationPrincipal Jwt jwt,
                                                        @RequestBody @Valid CreateProductRequest request){
        Long sellerId = jwt.getClaim("publicId");
        return ResponseEntity.status(HttpStatus.CREATED).body(productService.createProduct(sellerId, request));
    }

    @PutMapping
    public ResponseEntity<UpdateProductResponse> update(@AuthenticationPrincipal Jwt jwt,
                                                        @RequestBody @Valid UpdateProductRequest request){
        Long sellerId = jwt.getClaim("publicId");
        return ResponseEntity.ok(productService.updateProduct(sellerId, request));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<String> delete(@AuthenticationPrincipal Jwt jwt, @PathVariable Integer id) {
        Long sellerId = jwt.getClaim("publicId");
        return ResponseEntity.ok(productService.deleteProduct(sellerId, id));
    }
}


